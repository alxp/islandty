/**
 * Helpers shared by `npm run doctor` and `npm run build:sharp`.
 *
 * Sharp only gets JPEG 2000 (JP2) support when it is compiled against a
 * system libvips that was itself built with OpenJPEG. On macOS the usual
 * blocker is Homebrew's keg-only `libarchive`: libvips' pkg-config file
 * lists it in `Requires.private`, but its `libarchive.pc` is not on
 * pkg-config's default search path, so `pkg-config --libs vips-cpp` fails
 * even though both vips and libarchive are installed.
 */

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Sharp 0.35.6 refuses to compile against older libvips (hard #error).
export const MIN_VIPS_VERSION = '8.18.8';
export const MIN_NODE_MAJOR = 22;
export const MIN_NPM_MAJOR = 11;

/**
 * Run a command and always return a result object instead of throwing.
 * Output is captured, which keeps CLI output tidy and makes this testable.
 */
export function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: options.env ? { ...process.env, ...options.env } : process.env,
    encoding: 'utf8',
  });

  const stdout = (result.stdout ?? '').trim();
  const stderr = (result.stderr ?? '').trim();

  return {
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout,
    stderr,
    output: [stdout, stderr].filter(Boolean).join('\n'),
    error: result.error,
  };
}

/** Compare dotted numeric versions, ignoring pre-release suffixes. */
export function versionAtLeast(actual, minimum) {
  const parse = (value) =>
    String(value ?? '')
      .replace(/^v/, '')
      .split(/[.+-]/)
      .slice(0, 3)
      .map((part) => Number.parseInt(part, 10))
      .map((part) => (Number.isFinite(part) ? part : 0));

  const a = parse(actual);
  const b = parse(minimum);

  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) {
      return a[i] > b[i];
    }
  }
  return true;
}

/** Return package names pkg-config reported as missing, preserving order. */
export function parseMissingPackages(text = '') {
  const names = new Set();

  for (const match of text.matchAll(/Package '([^']+)', required by '[^']+', not found/g)) {
    names.add(match[1]);
  }
  for (const match of text.matchAll(/Package ([^\s,']+) was not found/g)) {
    names.add(match[1]);
  }

  return [...names];
}

/** pkg-config's built-in search path plus anything the user already set. */
export function pkgConfigDefaultPath() {
  const parts = [];
  const pcPath = runCommand('pkg-config', ['--variable', 'pc_path', 'pkg-config']);

  if (pcPath.ok && pcPath.stdout) {
    parts.push(...pcPath.stdout.split(path.delimiter));
  }
  if (process.env.PKG_CONFIG_PATH) {
    parts.push(...process.env.PKG_CONFIG_PATH.split(path.delimiter));
  }

  return dedupe(parts.filter(Boolean));
}

/** `brew --prefix`, or '' on other platforms / when Homebrew is absent. */
export function getBrewPrefix() {
  if (process.platform !== 'darwin') {
    return '';
  }
  const result = runCommand('brew', ['--prefix']);
  return result.ok ? result.stdout : '';
}

/**
 * Every pkg-config directory Homebrew could contribute, including keg-only
 * formulae such as libarchive that are not linked into <prefix>/lib/pkgconfig.
 */
export function brewPkgConfigDirs(brewPrefix) {
  if (!brewPrefix) {
    return [];
  }

  const dirs = [path.join(brewPrefix, 'lib', 'pkgconfig')];
  const optDir = path.join(brewPrefix, 'opt');

  try {
    for (const entry of readdirSync(optDir, { withFileTypes: true })) {
      dirs.push(path.join(optDir, entry.name, 'lib', 'pkgconfig'));
    }
  } catch {
    // Homebrew without an `opt` directory is unexpected but harmless.
  }

  return dedupe(dirs.filter((dir) => existsSync(dir)));
}

/**
 * Find a PKG_CONFIG_PATH that can fully resolve vips-cpp.
 *
 * If pkg-config reports a missing dependency (most often libarchive), look
 * for `<name>.pc` among Homebrew's keg-only formulae and retry.
 */
export function resolveVipsPkgConfig({ extraDirs = [] } = {}) {
  const dirs = dedupe([...pkgConfigDefaultPath(), ...extraDirs]);
  const brewDirs = brewPkgConfigDirs(getBrewPrefix());
  const triedNames = new Set();

  let lastOutput = '';
  let version = '';
  let missing = [];

  // Locate missing .pc files among Homebrew's opt directories (which include
  // keg-only formulae) and add their directories to the search path.
  const addMissing = (names) => {
    let added = false;
    for (const name of names) {
      if (triedNames.has(name)) {
        continue;
      }
      triedNames.add(name);

      const dir = brewDirs.find((candidate) =>
        existsSync(path.join(candidate, `${name}.pc`)),
      );
      if (dir && !dirs.includes(dir)) {
        dirs.push(dir);
        added = true;
      }
    }
    return added;
  };

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const env = { PKG_CONFIG_PATH: dirs.join(path.delimiter) };

    const modversion = runCommand('pkg-config', ['--modversion', 'vips-cpp'], { env });
    if (!modversion.ok) {
      lastOutput = modversion.output;
      missing = parseMissingPackages(lastOutput);
      if (!addMissing(missing)) {
        break;
      }
      continue;
    }
    version = modversion.stdout;

    const libs = runCommand('pkg-config', ['--libs', 'vips-cpp'], { env });
    if (libs.ok) {
      return {
        ok: true,
        version,
        dirs,
        pkgConfigPath: dirs.join(path.delimiter),
        error: '',
        missing: [],
      };
    }

    lastOutput = libs.output;
    missing = parseMissingPackages(lastOutput);

    if (!addMissing(missing)) {
      break;
    }
  }

  return {
    ok: false,
    version,
    dirs,
    pkgConfigPath: dirs.join(path.delimiter),
    error: lastOutput,
    missing,
  };
}

/**
 * Load sharp in a child process and report what its bundled libvips supports.
 * A child process keeps a broken native module from crashing the CLI.
 */
export function probeSharp(root) {
  const script = `
const sharp = require('sharp');
process.stdout.write(JSON.stringify({
  vips: sharp.versions.vips,
  jp2Input: Boolean(sharp.format.jp2 && sharp.format.jp2.input.file),
  jp2Output: Boolean(sharp.format.jp2 && sharp.format.jp2.output.file)
}));
`;

  const result = runCommand(process.execPath, ['-e', script], { cwd: root });
  if (!result.ok) {
    return {
      ok: false,
      error: result.output || result.error?.message || 'sharp could not be loaded',
    };
  }

  try {
    return { ok: true, ...JSON.parse(result.stdout) };
  } catch (error) {
    return { ok: false, error: `Could not parse sharp output: ${error.message}` };
  }
}

/** Create a throwaway IIIF tile pyramid, which exercises libvips' dzsave. */
export function probeTiling(root) {
  const script = `
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'islandty-doctor-'));
  try {
    await sharp({ create: { width: 16, height: 16, channels: 3, background: '#ffffff' } })
      .tile({ layout: 'iiif', id: 'https://example.org/islandty-doctor' })
      .toFile(dir);
    if (!fs.existsSync(path.join(dir, 'info.json'))) {
      throw new Error('tile pyramid was written without an info.json');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
`;

  const result = runCommand(process.execPath, ['-e', script], { cwd: root });
  return { ok: result.ok, error: result.output || result.error?.message || '' };
}

export function dedupe(values) {
  return [...new Set(values)];
}

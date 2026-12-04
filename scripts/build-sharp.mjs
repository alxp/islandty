#!/usr/bin/env node
/**
 * Build sharp against the system libvips so it can decode JPEG 2000.
 *
 * This replaces the bare `npm explore sharp -- npm run build` documented on
 * sharp's site: it locates Homebrew's keg-only libarchive, prints a clear
 * error when libvips is missing or too old, and verifies JP2 + tiling support
 * afterwards.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  MIN_VIPS_VERSION,
  probeSharp,
  probeTiling,
  resolveVipsPkgConfig,
  runCommand,
  versionAtLeast,
} from './lib/vips.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function printVipsInstallHelp() {
  console.error(`
Install libvips ${MIN_VIPS_VERSION} or newer, built with OpenJPEG, then retry.

  macOS (Homebrew):
    brew install vips libarchive
    npm run build:sharp

  Debian/Ubuntu:
    sudo apt-get install -y libvips-dev pkg-config
    npm run build:sharp

  Other Linux distributions often ship a libvips older than
  ${MIN_VIPS_VERSION}. See docs/jp2.md, and use the Dockerfile as a working
  source-build recipe.

If libvips lives outside pkg-config's default search path, set
PKG_CONFIG_PATH to the directory containing vips-cpp.pc and re-run.
`);
}

function printPkgConfigFailure(resolved) {
  console.error('  Could not get compile flags for libvips via pkg-config.');

  if (resolved.missing.includes('vips-cpp')) {
    printVipsInstallHelp();
    return;
  }

  if (resolved.missing.length > 0) {
    console.error(`  Missing pkg-config package(s): ${resolved.missing.join(', ')}`);
    console.error(`
  A dependency of libvips is installed but its .pc file is not on
  PKG_CONFIG_PATH. Homebrew's libarchive is keg-only for exactly this reason.

    macOS:
      PKG_CONFIG_PATH="$(brew --prefix libarchive)/lib/pkgconfig" npm run build:sharp

    Debian/Ubuntu:
      sudo apt-get install -y libarchive-dev
      npm run build:sharp
`);
  } else {
    console.error(resolved.error ? `\n${resolved.error}\n` : '');
    printVipsInstallHelp();
  }
}

function main() {
  console.log('Islandty: building sharp against system libvips');

  if (!existsSync(path.join(root, 'node_modules', 'sharp'))) {
    console.error('  node_modules/sharp is missing. Run "npm install" first.');
    process.exit(1);
  }

  const pkgConfig = runCommand('pkg-config', ['--version']);
  if (!pkgConfig.ok) {
    console.error(`
  pkg-config was not found.

  Install it, then re-run "npm run build:sharp":

    macOS:          brew install pkg-config
    Debian/Ubuntu:  sudo apt-get install -y pkg-config
`);
    process.exit(1);
  }

  const resolved = resolveVipsPkgConfig();
  if (!resolved.ok) {
    printPkgConfigFailure(resolved);
    process.exit(1);
  }

  console.log(`  Found libvips ${resolved.version} via pkg-config`);
  console.log(`  PKG_CONFIG_PATH=${resolved.pkgConfigPath}`);

  if (!versionAtLeast(resolved.version, MIN_VIPS_VERSION)) {
    const forced = process.env.SHARP_FORCE_GLOBAL_LIBVIPS === '1';
    const message = `  libvips ${resolved.version} is older than sharp's ${MIN_VIPS_VERSION} minimum.`;
    if (!forced) {
      console.error(message);
      printVipsInstallHelp();
      process.exit(1);
    }
    console.warn(`${message} Continuing because SHARP_FORCE_GLOBAL_LIBVIPS=1.`);
  }

  if (process.env.SHARP_IGNORE_GLOBAL_LIBVIPS) {
    console.error(
      '  SHARP_IGNORE_GLOBAL_LIBVIPS is set; sharp would build against its\n' +
        '  bundled libvips, which cannot decode JP2. Unset it and re-run.',
    );
    process.exit(1);
  }

  console.log('  Compiling sharp (this can take a few minutes)...');

  const build = spawnSync(npm, ['explore', 'sharp', '--', 'npm', 'run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PKG_CONFIG_PATH: resolved.pkgConfigPath },
  });

  if (build.status !== 0) {
    console.error(`
  sharp's build failed. The compiler output above is the authoritative error.

  Common causes:
    * libvips was not built with OpenJPEG (reinstall a JP2-capable libvips).
    * libarchive headers are missing, so vips.pc cannot be resolved.
    * A C++ toolchain (Xcode Command Line Tools / build-essential) is missing.

  Run "npm run doctor" for a diagnosis.
`);
    process.exit(build.status ?? 1);
  }

  const sharp = probeSharp(root);
  if (!sharp.ok) {
    console.error(`\n  sharp built but could not be loaded:\n  ${sharp.error}\n`);
    process.exit(1);
  }

  if (!sharp.jp2Input) {
    console.error(`
  sharp still cannot decode JPEG 2000 (libvips ${sharp.vips}).

  This usually means libvips was not detected at build time. Check that
  "pkg-config --modversion vips-cpp" works and that the vips package was
  built with OpenJPEG, then reinstall dependencies and retry:

    rm -rf node_modules/sharp
    npm install
    npm run build:sharp
`);
    process.exit(1);
  }

  const tiling = probeTiling(root);
  if (!tiling.ok) {
    const dzsave = /dzsave/i.test(tiling.error);
    console.error(`
  sharp can decode JP2 but cannot write IIIF tile pyramids.
${dzsave ? '  libvips reports that dzsave is missing, which means it was built\n  without libarchive support.' : ''}

  Install libarchive's development headers and rebuild libvips:
    macOS:          brew install libarchive && npm run build:sharp
    Debian/Ubuntu:  sudo apt-get install -y libarchive-dev && npm run build:sharp
`);
    process.exit(1);
  }

  console.log(`
  Done. sharp is using libvips ${sharp.vips} with JPEG 2000 and IIIF tiling.

  Run "npm run doctor" to check the rest of your environment.
`);
}

main();

#!/usr/bin/env node
/**
 * Check that this checkout can run Islandty, with an emphasis on the Sharp /
 * libvips / JPEG 2000 setup that is easy to get wrong.
 *
 * Every failure prints the exact command that fixes it. Run with --strict to
 * make warnings (for example, missing JP2 support) exit non-zero.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnvFile } from './lib/env.mjs';
import {
  MIN_NODE_MAJOR,
  MIN_NPM_MAJOR,
  MIN_VIPS_VERSION,
  probeSharp,
  probeTiling,
  resolveVipsPkgConfig,
  runCommand,
  versionAtLeast,
} from './lib/vips.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const strict = process.argv.includes('--strict');
const verbose = process.argv.includes('--verbose');

const counts = { ok: 0, warn: 0, fail: 0 };

function status(kind, message, details = []) {
  counts[kind] += 1;
  const label = kind === 'ok' ? ' ok ' : kind === 'warn' ? 'warn' : 'FAIL';
  console.log(`  ${label}  ${message}`);
  for (const detail of details) {
    console.log(`        ${detail}`);
  }
}

/** A warning that becomes a failure under --strict. */
function optional(message, details = []) {
  status(strict ? 'fail' : 'warn', message, details);
}

function section(title) {
  console.log(`\n${title}`);
}

function npmInstallHint() {
  return [
    'Install dependencies, then check again:',
    '  npm install',
    '  npm run doctor',
  ];
}

function vipsInstallHelp() {
  return [
    'Sharp needs libvips built with OpenJPEG. Install it, then rebuild sharp:',
    '  macOS:          brew install vips libarchive && npm run build:sharp',
    '  Debian/Ubuntu:  sudo apt-get install -y libvips-dev libarchive-dev pkg-config && npm run build:sharp',
    'See docs/jp2.md for JP2 setup and troubleshooting.',
  ];
}

function firstErrorLine(text = '') {
  return (
    text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('at ')) || 'unknown error'
  );
}

function configuredValue(fileEnv, key) {
  return fileEnv?.[key] ?? process.env[key] ?? '';
}

function looksLikeUrl(value) {
  return /^https?:\/\//i.test(value);
}

function checkRuntime() {
  section('Runtime');

  const nodeVersion = process.versions.node;
  if (versionAtLeast(nodeVersion, `${MIN_NODE_MAJOR}.0.0`)) {
    status('ok', `Node.js ${nodeVersion} (requires >= ${MIN_NODE_MAJOR})`);
  } else {
    status('fail', `Node.js ${nodeVersion} is too old (requires >= ${MIN_NODE_MAJOR})`, [
      'Install a newer Node.js: https://nodejs.org/',
      'With nvm: nvm install 22 && nvm use 22',
    ]);
  }

  const npmVersion = runCommand(npm, ['--version']);
  if (!npmVersion.ok) {
    status('fail', 'npm could not be run', [
      'Install npm: https://docs.npmjs.com/downloading-and-installing-node-js-and-npm',
    ]);
  } else if (versionAtLeast(npmVersion.stdout, `${MIN_NPM_MAJOR}.0.0`)) {
    status('ok', `npm ${npmVersion.stdout} (requires >= ${MIN_NPM_MAJOR})`);
  } else {
    status('fail', `npm ${npmVersion.stdout} is too old (requires >= ${MIN_NPM_MAJOR})`, [
      'mirador-textoverlay requires npm >= 11.',
      'Upgrade with: npm install -g npm@latest',
    ]);
  }
}

function checkDependencies() {
  section('Dependencies');

  const sharpPackagePath = path.join(root, 'node_modules', 'sharp', 'package.json');
  if (!existsSync(sharpPackagePath)) {
    status('fail', 'node_modules/sharp is missing', npmInstallHint());
    return { installed: false, sharp: null, sharpVersion: '' };
  }

  let sharpVersion = '';
  try {
    sharpVersion = JSON.parse(readFileSync(sharpPackagePath, 'utf8')).version ?? '';
  } catch {
    // A corrupt package.json will surface when sharp is probed.
  }

  status('ok', `dependencies installed${sharpVersion ? ` (sharp ${sharpVersion})` : ''}`);

  // A stale node_modules is easy to miss: npm run build:sharp will happily
  // rebuild whatever version is installed, and the next npm install replaces
  // it with the prebuilt (JP2-less) binary from the lockfile.
  try {
    const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    const lockedSharp = lock.packages?.['node_modules/sharp']?.version;
    if (lockedSharp && sharpVersion && lockedSharp !== sharpVersion) {
      optional(
        `installed sharp ${sharpVersion} does not match package-lock.json (${lockedSharp})`,
        [
          'node_modules is out of date. Update it, then rebuild sharp:',
          '  npm install',
          '  npm run build:sharp',
        ],
      );
    }
  } catch {
    // A missing or unreadable lockfile is not fatal; npm install will fix it.
  }

  const sharp = probeSharp(root);
  if (!sharp.ok) {
    status('fail', 'sharp could not be loaded', [
      firstErrorLine(sharp.error),
      'If you just upgraded Node.js or re-ran npm install, rebuild sharp:',
      '  npm run build:sharp',
    ]);
    return { installed: true, sharp: null, sharpVersion };
  }

  status('ok', `sharp loaded with libvips ${sharp.vips}`);

  if (sharp.jp2Input && sharp.jp2Output) {
    status('ok', 'JPEG 2000 decode and encode are available');
  } else {
    optional(
      `Native JPEG 2000 support is not available (sharp is using libvips ${sharp.vips})`,
      [
        'Sharp is using its bundled libvips, which is compiled with OpenJPEG disabled.',
        'Islandty can still run; JP2 handling falls back to the WASM decoder.',
        'TIFF images are unaffected, and "npm test" exercises the fallback.',
        ...vipsInstallHelp(),
      ],
    );
  }

  const tiling = probeTiling(root);
  if (tiling.ok) {
    status('ok', 'IIIF tile pyramids can be written (dzsave)');
  } else {
    const reason = /dzsave/i.test(tiling.error)
      ? 'libvips was built without libarchive, so dzsave is missing.'
      : firstErrorLine(tiling.error);
    status('fail', 'IIIF tile pyramids cannot be written', [
      reason,
      'Install libarchive development headers, then rebuild libvips and sharp:',
      '  macOS:          brew install libarchive && npm run build:sharp',
      '  Debian/Ubuntu:  sudo apt-get install -y libarchive-dev && npm run build:sharp',
    ]);
  }

  return { installed: true, sharp, sharpVersion };
}

function checkSystemVips() {
  section('System libvips (needed to rebuild sharp)');

  const pkgConfig = runCommand('pkg-config', ['--version']);
  if (!pkgConfig.ok) {
    optional('pkg-config was not found', [
      'You only need it to rebuild sharp against system libvips.',
      '  macOS:          brew install pkg-config',
      '  Debian/Ubuntu:  sudo apt-get install -y pkg-config',
    ]);
    return;
  }

  const resolved = resolveVipsPkgConfig();

  if (resolved.ok) {
    if (versionAtLeast(resolved.version, MIN_VIPS_VERSION)) {
      status('ok', `pkg-config resolves vips-cpp ${resolved.version} (requires >= ${MIN_VIPS_VERSION})`);
    } else {
      optional(`libvips ${resolved.version} is older than sharp's ${MIN_VIPS_VERSION} minimum`, [
        'Rebuilding sharp against this libvips would fail.',
        'Upgrade libvips, or build it from source with -Dopenjpeg=enabled.',
        'See docs/jp2.md for JP2 setup and troubleshooting.',
      ]);
    }

    if (verbose) {
      console.log(`        PKG_CONFIG_PATH=${resolved.pkgConfigPath}`);
    }
    return;
  }

  const details = [];

  if (resolved.missing.includes('vips-cpp')) {
    details.push('libvips was not found via pkg-config.');
    details.push(...vipsInstallHelp());
  } else if (resolved.missing.length > 0) {
    details.push(`Missing pkg-config package(s): ${resolved.missing.join(', ')}`);
    if (resolved.missing.includes('libarchive')) {
      details.push(
        "Homebrew's libarchive is keg-only, so libarchive.pc is not on pkg-config's default path.",
        'Use "npm run build:sharp" instead of sharp\'s bare build command; it adds that path.',
        'Or set PKG_CONFIG_PATH="$(brew --prefix libarchive)/lib/pkgconfig".',
      );
    } else {
      details.push('Install the development packages for these libraries and retry.');
    }
  } else {
    details.push(firstErrorLine(resolved.error));
    details.push(...vipsInstallHelp());
  }

  optional('pkg-config cannot resolve vips-cpp', details);
}

function checkConfiguration() {
  section('Configuration');

  const envPath = path.join(root, '.env');
  const envExists = existsSync(envPath);
  const fileEnv = envExists ? readEnvFile(envPath) : null;

  const hasEnvironmentConfig =
    Boolean(process.env.dataFileName) || Boolean(process.env.inputMediaPath);

  if (envExists) {
    status('ok', '.env found');
  } else if (hasEnvironmentConfig) {
    status('ok', 'configuration supplied by environment variables');
  } else {
    status('fail', '.env not found', [
      'Create one from the sample file:',
      '  cp sample.env .env',
      'Then edit dataFileName and inputMediaPath to point at your CSV and media folder.',
    ]);
    return;
  }

  const dataFileName = configuredValue(fileEnv, 'dataFileName');
  if (!dataFileName) {
    status('fail', 'dataFileName is not set', [
      'Set it in .env, for example:',
      '  dataFileName=../islandora_demo_objects/create_islandora_objects.csv',
      'It can also be a Google Sheets sharing URL.',
    ]);
  } else if (looksLikeUrl(dataFileName)) {
    status('ok', `dataFileName is a URL: ${dataFileName}`);
  } else if (existsSync(path.resolve(root, dataFileName))) {
    status('ok', `dataFileName -> ${dataFileName}`);
  } else {
    status('fail', `dataFileName points to a missing file: ${dataFileName}`, [
      'Fix dataFileName in .env, or clone the demo objects next to this folder',
      '(see "Quick Start with Islandora Demo Objects" in README.md).',
    ]);
  }

  const inputMediaPath = configuredValue(fileEnv, 'inputMediaPath');
  if (!inputMediaPath) {
    status('fail', 'inputMediaPath is not set', [
      'Set it in .env to the folder that contains your media files, for example:',
      '  inputMediaPath=../islandora_demo_objects',
    ]);
  } else if (existsSync(path.resolve(root, inputMediaPath))) {
    status('ok', `inputMediaPath -> ${inputMediaPath}`);
  } else {
    status('fail', `inputMediaPath points to a missing directory: ${inputMediaPath}`, [
      'Fix inputMediaPath in .env. For the demo data it should look like:',
      '  inputMediaPath=../islandora_demo_objects',
    ]);
  }

  const missingSettings = ['contentPath', 'outputDir', 'linkedAgentPath'].filter(
    (key) => !configuredValue(fileEnv, key),
  );
  if (missingSettings.length > 0) {
    status('fail', `missing required setting(s): ${missingSettings.join(', ')}`, [
      'Copy the missing entries from sample.env, or start fresh:',
      '  cp sample.env .env',
    ]);
  } else {
    status('ok', 'contentPath, outputDir, and linkedAgentPath are set');
  }
}

function summary() {
  console.log('');

  if (counts.fail > 0) {
    console.error(
      `Result: ${counts.fail} problem(s) need attention. Fix the FAIL items above, ` +
        'then run "npm run doctor" again.',
    );
    process.exit(1);
  }

  if (counts.warn > 0) {
    const note = strict ? ' (warnings are failures because --strict was used)' : '';
    console.log(
      `Result: ready with ${counts.warn} warning(s)${note}. ` +
        'Review the items above, then start the site with: npm start',
    );
    process.exit(strict ? 1 : 0);
  }

  console.log('Result: all checks passed. Start the site with: npm start');
}

function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`Islandty doctor

Usage: npm run doctor [-- --strict] [-- --verbose]

  --strict   exit non-zero on warnings (for example, no JP2 support)
  --verbose  show the resolved PKG_CONFIG_PATH

Checks Node.js, npm, sharp's libvips/JP2/tiling support, system libvips,
and the .env configuration needed by "npm start".
`);
    return;
  }

  console.log('Islandty doctor');
  console.log(`Project: ${root}`);
  console.log('Checking Node.js, npm, sharp/JP2, system libvips, and .env.');

  checkRuntime();
  const deps = checkDependencies();
  checkSystemVips();
  checkConfiguration();

  if (!deps.installed) {
    console.log('\nsharp checks were skipped until "npm install" succeeds.');
  }

  summary();
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main();
}

export { main };

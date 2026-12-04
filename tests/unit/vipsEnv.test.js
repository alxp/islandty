import { describe, test, expect } from 'vitest';
import { parseEnv, readEnvFile } from '../../scripts/lib/env.mjs';
import {
  MIN_VIPS_VERSION,
  parseMissingPackages,
  versionAtLeast,
} from '../../scripts/lib/vips.mjs';

describe('vips environment helpers', () => {
  describe('versionAtLeast', () => {
    test('accepts the minimum version and newer', () => {
      expect(versionAtLeast('8.18.8', MIN_VIPS_VERSION)).toBe(true);
      expect(versionAtLeast('8.19.0', MIN_VIPS_VERSION)).toBe(true);
      expect(versionAtLeast('9.0.0', MIN_VIPS_VERSION)).toBe(true);
    });

    test('rejects older versions', () => {
      expect(versionAtLeast('8.18.7', MIN_VIPS_VERSION)).toBe(false);
      expect(versionAtLeast('8.15.2', MIN_VIPS_VERSION)).toBe(false);
      expect(versionAtLeast('7.99.99', MIN_VIPS_VERSION)).toBe(false);
    });

    test('ignores pre-release suffixes', () => {
      expect(versionAtLeast('8.19.0-rc2', MIN_VIPS_VERSION)).toBe(true);
    });

    test('treats missing or malformed versions as too old', () => {
      expect(versionAtLeast('', MIN_VIPS_VERSION)).toBe(false);
      expect(versionAtLeast(undefined, MIN_VIPS_VERSION)).toBe(false);
    });
  });

  describe('parseMissingPackages', () => {
    test('finds dependencies from pkg-config output', () => {
      const output = `
Package libarchive was not found in the pkg-config search path.
Perhaps you should add the directory containing \`libarchive.pc'
Package 'libarchive', required by 'vips', not found
gyp: Call to 'pkg-config --libs vips-cpp' returned exit status 1
`;
      expect(parseMissingPackages(output)).toEqual(['libarchive']);
    });

    test('finds a missing top-level package', () => {
      expect(
        parseMissingPackages(
          'Package vips-cpp was not found in the pkg-config search path.',
        ),
      ).toEqual(['vips-cpp']);
    });

    test('returns an empty list when nothing is missing', () => {
      expect(parseMissingPackages('-L/opt/homebrew/lib -lvips-cpp -lvips')).toEqual([]);
    });
  });
});

describe('dotenv parsing for doctor', () => {
  test('reads plain, quoted, commented, and exported values', () => {
    const values = parseEnv(`
# comment
dataFileName=../islandora_demo_objects/create_islandora_objects.csv
serverHost="http://localhost:8080"
linkedAgentPath='linked-agent'
export outputDir=web
`);
    expect(values.dataFileName).toBe(
      '../islandora_demo_objects/create_islandora_objects.csv',
    );
    expect(values.serverHost).toBe('http://localhost:8080');
    expect(values.linkedAgentPath).toBe('linked-agent');
    expect(values.outputDir).toBe('web');
  });

  test('returns null when the .env file is absent', () => {
    expect(readEnvFile('/nonexistent/islandty/.env')).toBeNull();
  });

  test('sample.env contains the settings doctor checks', () => {
    const values = readEnvFile('sample.env');
    expect(values).not.toBeNull();
    expect(values.dataFileName).toBeTruthy();
    expect(values.inputMediaPath).toBeTruthy();
    expect(values.contentPath).toBeTruthy();
    expect(values.outputDir).toBeTruthy();
    expect(values.linkedAgentPath).toBeTruthy();
  });
});

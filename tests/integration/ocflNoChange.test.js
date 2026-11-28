import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';

const { loadEnvSync } = await import('../helpers.js');
loadEnvSync('fixtures/config/.env.test_ocfl');

const fixtureRoot = path.resolve('tests/fixtures');
const outputRoot = path.resolve('tests/output/ocfl-no-change');
const inputRoot = path.join(outputRoot, 'input');
const stagingRoot = path.join(outputRoot, 'staging');
const ocflRoot = path.join(outputRoot, 'ocfl-files');
const inventoryPath = path.join(ocflRoot, 'pdf-1', 'inventory.json');
const mergedConfigPath = path.resolve('config/mergedIslandtyFieldInfo.json');

process.env.NODE_ENV = 'test';
process.env.dataFileName = path.join(fixtureRoot, 'csv/pdf.csv');
process.env.inputMediaPath = inputRoot;
process.env.outputDir = outputRoot;
process.env.ocflRoot = ocflRoot;
process.env.contentPath = 'test-content';
process.env.stagingDir = stagingRoot;
process.env.objectStagingPath = 'objects';
process.env.linkedAgentStagingPath = 'agents';
process.env.linkedAgentPath = 'test-agents';
process.env.ocfl = 'true';
process.env.CSVOverrideFieldInfo = 'false';

const { main } = await import('../../src/islandty/commands/readCSV.js');

const readInventory = () =>
  JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));

const runCapturingLogs = async () => {
  const logs = [];
  const spy = vi.spyOn(console, 'log').mockImplementation((...args) => {
    logs.push(args.join(' '));
  });
  try {
    await main();
  } finally {
    spy.mockRestore();
  }
  return logs.join('\n');
};

describe('OCFL unchanged object handling', () => {
  let originalConfig;
  let versionsAfterFirst;
  let versionsAfterSecond;
  let versionsAfterThird;
  let secondRunLogs;
  let thirdRunLogs;

  beforeAll(async () => {
    originalConfig = fs.readFileSync(mergedConfigPath);
    await fsp.rm(outputRoot, { recursive: true, force: true });
    await fsp.mkdir(inputRoot, { recursive: true });
    await fsp.copyFile(
      path.join(fixtureRoot, 'media/sample.pdf'),
      path.join(inputRoot, 'sample.pdf'),
    );

    await main();
    versionsAfterFirst = Object.keys(readInventory().versions);

    secondRunLogs = await runCapturingLogs();
    versionsAfterSecond = Object.keys(readInventory().versions);

    await fsp.appendFile(path.join(inputRoot, 'sample.pdf'), '\n% changed\n');
    thirdRunLogs = await runCapturingLogs();
    versionsAfterThird = Object.keys(readInventory().versions);
  });

  afterAll(async () => {
    fs.writeFileSync(mergedConfigPath, originalConfig);
    await fsp.rm(outputRoot, { recursive: true, force: true });
  });

  test('does not create a version or log an update when nothing changed', () => {
    expect(versionsAfterFirst).toEqual(['v1']);
    expect(versionsAfterSecond).toEqual(['v1']);
    expect(secondRunLogs).not.toContain('No changes detected');
    expect(secondRunLogs).not.toMatch(/OCFL object pdf-1/);
  });

  test('still creates a version when a file changes', () => {
    expect(thirdRunLogs).toContain('Updated OCFL object pdf-1 with changes');
    expect(versionsAfterThird).toContain('v2');
  });
});

import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const { loadEnvSync } = await import('../helpers.js');
loadEnvSync('fixtures/config/.env.test');

const fixtureRoot = path.resolve('tests/fixtures');
const outputRoot = path.resolve('tests/output/digital-documents-integration');
const stagingRoot = path.join(outputRoot, 'staging');
const mergedConfigPath = path.resolve('config/mergedIslandtyFieldInfo.json');

process.env.NODE_ENV = 'test';
process.env.dataFileName = path.join(fixtureRoot, 'csv/digital-documents.csv');
process.env.inputMediaPath = path.join(fixtureRoot, 'media');
process.env.outputDir = outputRoot;
process.env.contentPath = 'test-content';
process.env.stagingDir = stagingRoot;
process.env.objectStagingPath = 'objects';
process.env.linkedAgentStagingPath = 'agents';
process.env.ocfl = 'false';
process.env.CSVOverrideFieldInfo = 'false';

const { main } = await import('../../src/islandty/commands/readCSV.js');
const islandtyHelpers = await import('../../src/_data/islandtyHelpers.js');

const readFrontmatter = async (filePath) => {
  const content = await fsp.readFile(filePath, 'utf8');
  const match = content.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error(`No frontmatter found in ${filePath}`);
  return yaml.load(match[1]);
};

describe('readCSV Digital Document ingest integration', () => {
  let originalConfig;

  beforeAll(async () => {
    originalConfig = fs.readFileSync(mergedConfigPath);
    await fsp.rm(outputRoot, { recursive: true, force: true });
    await fsp.mkdir(outputRoot, { recursive: true });
    await main();
  });

  afterAll(async () => {
    fs.writeFileSync(mergedConfigPath, originalConfig);
    await fsp.rm(outputRoot, { recursive: true, force: true });
  });

  test('writes staging frontmatter with PDF and extracted text paths', async () => {
    const staged = await readFrontmatter(
      path.join(stagingRoot, 'objects', 'pdf-1.md'),
    );

    expect(staged.field_model).toBe('Digital Document');
    expect(staged.file).toBe('/test-content/pdf-1/sample.pdf');
    expect(staged.extracted).toBe(
      '/test-content/pdf-1/sample.pdf.extracted.txt',
    );
    expect(staged.item.file).toBe('/test-content/pdf-1/sample.pdf');
    expect(staged.item.extracted).toBe(
      '/test-content/pdf-1/sample.pdf.extracted.txt',
    );
    expect(islandtyHelpers.getLayoutForItem(staged.item)).toBe(
      'partials/PDF-Document.html',
    );
  });

  test('copies the PDF and generated text into the output directory', async () => {
    const objectDir = path.join(outputRoot, 'test-content', 'pdf-1');

    const pdf = await fsp.readFile(path.join(objectDir, 'sample.pdf'));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

    const text = await fsp.readFile(
      path.join(objectDir, 'sample.pdf.extracted.txt'),
      'utf8',
    );
    expect(text).toContain('token001');
  });

  test('stages a generic Digital Document without extracted text', async () => {
    const staged = await readFrontmatter(
      path.join(stagingRoot, 'objects', 'doc-1.md'),
    );

    expect(staged.field_model).toBe('Digital Document');
    expect(staged.file).toBe('/test-content/doc-1/file1.txt');
    expect(staged.extracted).toBeUndefined();
    expect(staged.item.extracted).toBeUndefined();
    expect(islandtyHelpers.getLayoutForItem(staged.item)).toBe(
      'partials/Digital-Document.html',
    );
  });

  test('copies a non-PDF Digital Document without generating extracted text', async () => {
    const objectDir = path.join(outputRoot, 'test-content', 'doc-1');

    expect(fs.existsSync(path.join(objectDir, 'file1.txt'))).toBe(true);
    expect(
      fs.existsSync(path.join(objectDir, 'file1.txt.extracted.txt')),
    ).toBe(false);
  });
});

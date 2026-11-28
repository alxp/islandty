import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';

// Environment must be loaded before importing application modules.
const { loadEnvSync } = await import('../helpers.js');
loadEnvSync('fixtures/config/.env.test');

process.env.outputDir = path.resolve('tests/output/digital-document-model');
process.env.inputMediaPath = path.resolve('tests/fixtures/media');
process.env.contentPath = 'test-content';
process.env.ocfl = 'false';

const { default: DigitalDocumentModel } = await import(
  '../../src/islandty/ContentModels/DigitalDocument.js'
);

const outputRoot = process.env.outputDir;
const objectDir = (id) => path.join(outputRoot, process.env.contentPath, id);

describe('DigitalDocument content model', () => {
  let model;

  beforeAll(async () => {
    await fsp.rm(outputRoot, { recursive: true, force: true });
    await fsp.mkdir(outputRoot, { recursive: true });
    model = await new DigitalDocumentModel().init();
  });

  afterAll(async () => {
    try {
      await fsp.rm(outputRoot, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  test('buildFilesList retains the default file fields, including extracted', () => {
    const files = model.buildFilesList(
      { id: 'generic', file: 'file1.txt', extracted: 'existing.txt' },
      process.env.inputMediaPath,
      outputRoot,
    );

    expect(files['file1.txt']).toBe('file1.txt');
    expect(files['existing.txt']).toBe('existing.txt');
  });

  test('copies a non-PDF Digital Document like the default model', async () => {
    const item = {
      id: 'doc-1',
      title: 'Fixture Document',
      file: 'file1.txt',
    };

    await model.ingest(item, process.env.inputMediaPath, objectDir(item.id));

    expect(fs.existsSync(path.join(objectDir(item.id), 'file1.txt'))).toBe(true);
    expect(fs.existsSync(
      path.join(objectDir(item.id), 'file1.txt.extracted.txt'),
    )).toBe(false);
    expect(item.file).toBe('/test-content/doc-1/file1.txt');
    expect(item.extracted).toBeUndefined();
  });

  test('does not run PDF extraction when given a PDF file', async () => {
    const item = {
      id: 'doc-pdf',
      title: 'PDF on generic model',
      file: 'sample.pdf',
    };

    await model.ingest(item, process.env.inputMediaPath, objectDir(item.id));

    expect(fs.existsSync(path.join(objectDir(item.id), 'sample.pdf'))).toBe(true);
    expect(fs.existsSync(
      path.join(objectDir(item.id), 'sample.pdf.extracted.txt'),
    )).toBe(false);
    expect(item.extracted).toBeUndefined();
  });
});

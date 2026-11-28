import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Environment must be loaded before importing application modules.
const { loadEnvSync } = await import('../helpers.js');
loadEnvSync('fixtures/config/.env.test');

process.env.outputDir = path.resolve('tests/output/pdf-model');
process.env.inputMediaPath = path.resolve('tests/fixtures/media');
process.env.contentPath = 'test-content';
process.env.ocfl = 'false';

const { default: PDFDocumentModel } = await import(
  '../../src/islandty/ContentModels/PDFDocument.js'
);

const outputRoot = process.env.outputDir;
const objectDir = (id) => path.join(outputRoot, process.env.contentPath, id);

describe('PDFDocument content model', () => {
  let model;
  const originalTmpDir = process.env.TMPDIR;

  beforeAll(async () => {
    await fsp.rm(outputRoot, { recursive: true, force: true });
    await fsp.mkdir(outputRoot, { recursive: true });
    process.env.TMPDIR = path.join(outputRoot, 'tmp');
    model = await new PDFDocumentModel().init();
  });

  afterAll(async () => {
    if (originalTmpDir === undefined) {
      delete process.env.TMPDIR;
    } else {
      process.env.TMPDIR = originalTmpDir;
    }

    try {
      await fsp.rm(outputRoot, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  test('buildFilesList excludes the CSV extracted field', () => {
    const files = model.buildFilesList(
      { id: 'ignored', file: 'sample.pdf', extracted: 'stale.txt' },
      process.env.inputMediaPath,
      outputRoot,
    );

    expect(files['sample.pdf']).toBe('sample.pdf');
    expect(Object.keys(files)).not.toContain('stale.txt');
  });

  test('copies the PDF and generates extracted text', async () => {
    const item = {
      id: 'pdf-1',
      title: 'Fixture PDF',
      file: 'sample.pdf',
      extracted: 'stale.txt',
    };

    await model.ingest(item, process.env.inputMediaPath, objectDir(item.id));

    const pdfPath = path.join(objectDir(item.id), 'sample.pdf');
    const textPath = path.join(objectDir(item.id), 'sample.pdf.extracted.txt');

    expect(fs.existsSync(pdfPath)).toBe(true);
    expect(fs.existsSync(textPath)).toBe(true);

    const text = await fsp.readFile(textPath, 'utf8');
    expect(text).toContain('token001');
    expect(text).toContain('token700');

    expect(item.file).toBe('/test-content/pdf-1/sample.pdf');
    expect(item.extracted).toBe('/test-content/pdf-1/sample.pdf.extracted.txt');
  });

  test('degrades gracefully when text extraction fails', async () => {
    const item = {
      id: 'pdf-corrupt',
      title: 'Corrupt PDF',
      file: 'broken.pdf',
      extracted: 'stale.txt',
    };

    await expect(
      model.ingest(item, process.env.inputMediaPath, objectDir(item.id)),
    ).resolves.toBeUndefined();

    expect(fs.existsSync(path.join(objectDir(item.id), 'broken.pdf'))).toBe(true);
    expect(item.extracted).toBe('');
  });

  test('does not extract a non-PDF file passed directly to the model', async () => {
    const item = {
      id: 'pdf-wrong-type',
      title: 'Wrong type',
      file: 'file1.txt',
      extracted: 'stale.txt',
    };

    await model.ingest(item, process.env.inputMediaPath, objectDir(item.id));

    expect(fs.existsSync(path.join(objectDir(item.id), 'file1.txt'))).toBe(true);
    expect(fs.existsSync(
      path.join(objectDir(item.id), 'file1.txt.extracted.txt'),
    )).toBe(false);
    expect(item.extracted).toBe('');
  });

  test('does not leave its temporary directories behind', () => {
    const tempRoot = path.join(os.tmpdir(), 'islandty-pdf');
    const remaining = fs.existsSync(tempRoot) ? fs.readdirSync(tempRoot) : [];

    expect(remaining).toEqual([]);
  });
});

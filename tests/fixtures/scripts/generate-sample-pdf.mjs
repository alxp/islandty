#!/usr/bin/env node
// Generates the deterministic PDF fixture used by the PDF extraction and
// search-excerpt tests. Run with: node tests/fixtures/scripts/generate-sample-pdf.mjs
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');
const OUTPUT_PATH = path.resolve(__dirname, '../media/sample.pdf');
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 50;
const FONT_SIZE = 10;
const LINE_HEIGHT = 14;

const token = (number) => `token${String(number).padStart(3, '0')}`;

const tokens = (start, end) => {
  const values = [];
  for (let i = start; i <= end; i += 1) values.push(token(i));
  return values;
};

// Draw an array of words ten per line, returning the next available y.
const drawWordGrid = (page, font, words, startY) => {
  let y = startY;
  for (let i = 0; i < words.length; i += 10) {
    page.drawText(words.slice(i, i + 10).join(' '), {
      x: MARGIN,
      y,
      size: FONT_SIZE,
      font,
      color: rgb(0, 0, 0),
    });
    y -= LINE_HEIGHT;
  }
  return y;
};

// Wrap a paragraph to the page width, returning the next available y.
const drawParagraph = (page, font, text, startY) => {
  const maxWidth = PAGE_WIDTH - MARGIN * 2;
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, FONT_SIZE) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  let y = startY;
  for (const lineText of lines) {
    page.drawText(lineText, {
      x: MARGIN,
      y,
      size: FONT_SIZE,
      font,
      color: rgb(0, 0, 0),
    });
    y -= LINE_HEIGHT;
  }
  return y;
};

const generate = async () => {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Islandty sample PDF');
  pdf.setAuthor('Islandty');
  pdf.setSubject('Deterministic fixture for PDF text extraction tests');
  pdf.setCreator('tests/fixtures/scripts/generate-sample-pdf.mjs');
  pdf.setProducer('pdf-lib');
  pdf.setCreationDate(FIXED_DATE);
  pdf.setModificationDate(FIXED_DATE);

  const font = await pdf.embedFont(StandardFonts.Helvetica);

  // Page 1: token001-token350. These are the first words in the document.
  const page1 = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  drawWordGrid(page1, font, tokens(1, 350), PAGE_HEIGHT - MARGIN);

  // Page 2: token351-token500, then prose, then token501-token700. Keeping the
  // first 500 words tokenized makes the excerpt boundary deterministic.
  const page2 = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = drawWordGrid(page2, font, tokens(351, 500), PAGE_HEIGHT - MARGIN);
  y -= LINE_HEIGHT;

  const prose = [
    'This sample document contains deterministic text used by Islandty tests.',
    'The first five hundred words are numbered so search excerpts have a stable boundary.',
    'Later words, including token501 through token700, should not appear in a five hundred word excerpt.',
  ].join(' ');
  y = drawParagraph(page2, font, prose, y);
  y -= LINE_HEIGHT;

  drawWordGrid(page2, font, tokens(501, 700), y);

  const bytes = await pdf.save();
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, bytes);
  console.log(`Wrote ${OUTPUT_PATH} (${bytes.length} bytes)`);
};

generate().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

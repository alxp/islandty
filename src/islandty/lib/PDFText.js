import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const require = createRequire(import.meta.url);
const PDFJS_ROOT = path.dirname(require.resolve('pdfjs-dist/package.json'));
const STANDARD_FONT_DATA_URL = path.join(PDFJS_ROOT, 'standard_fonts/');

/**
 * Extract the text layer of a PDF, page by page.
 *
 * Uses the legacy PDF.js build because the modern build requires DOMMatrix,
 * which is not available in Node. Pages are separated by blank lines.
 *
 * @param {string} pdfPath Absolute or relative path to a PDF file.
 * @returns {Promise<string>} The extracted text.
 */
export async function extractFullText(pdfPath) {
  const data = new Uint8Array(await fs.readFile(pdfPath));
  const loadingTask = getDocument({ data, standardFontDataUrl: STANDARD_FONT_DATA_URL });

  try {
    const pdf = await loadingTask.promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const { items } = await page.getTextContent();

      const pageText = items
        .filter((item) => typeof item.str === 'string')
        .map((item) => item.str + (item.hasEOL ? '\n' : ' '))
        .join('')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      pages.push(pageText);
    }

    return pages.join('\n\n');
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Return at most `maxWords` whitespace-separated words from `text`.
 *
 * @param {string|undefined|null} text Source text.
 * @param {number|string} maxWords Maximum number of words to keep.
 * @returns {string} The truncated text, with words joined by single spaces.
 */
export function truncateWords(text, maxWords) {
  if (!text) return '';

  const limit = Number(maxWords);
  if (!Number.isFinite(limit) || limit <= 0) return '';

  return String(text).trim().split(/\s+/).filter(Boolean).slice(0, Math.floor(limit)).join(' ');
}

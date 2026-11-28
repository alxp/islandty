import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractFullText, truncateWords } from '../../src/islandty/lib/PDFText.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixturePdf = path.join(__dirname, '../fixtures/media/sample.pdf');

const token = (number) => `token${String(number).padStart(3, '0')}`;

describe('PDFText', () => {
  describe('extractFullText', () => {
    test('extracts text from both pages of the fixture PDF', async () => {
      const text = await extractFullText(fixturePdf);

      expect(text).toContain('token001');
      expect(text).toContain('token400');
      expect(text).toContain('token700');
      expect(text).toContain('deterministic text used by Islandty tests');
    });

    test('keeps the first 500 words as the deterministic token sequence', async () => {
      const text = await extractFullText(fixturePdf);
      const words = text.split(/\s+/).filter(Boolean);

      expect(words.length).toBeGreaterThan(700);
      expect(words.slice(0, 500)).toEqual(
        Array.from({ length: 500 }, (_, index) => token(index + 1)),
      );
      expect(words.slice(500)).toContain(token(700));
    });

    test('rejects a file that is not a readable PDF', async () => {
      await expect(
        extractFullText(path.join(__dirname, '../fixtures/media/file1.txt')),
      ).rejects.toThrow();
    });
  });

  describe('truncateWords', () => {
    test('keeps only the first maxWords words', () => {
      expect(truncateWords('a b c', 2)).toBe('a b');
    });

    test('returns the whole text when the limit is larger than the text', () => {
      expect(truncateWords('a b c', 10)).toBe('a b c');
    });

    test('handles empty and whitespace-only input', () => {
      expect(truncateWords('', 10)).toBe('');
      expect(truncateWords(undefined, 10)).toBe('');
      expect(truncateWords('   ', 10)).toBe('');
    });

    test('returns an empty string for a non-positive or invalid limit', () => {
      expect(truncateWords('a b c', 0)).toBe('');
      expect(truncateWords('a b c', -1)).toBe('');
      expect(truncateWords('a b c', 'nope')).toBe('');
    });

    test('normalizes whitespace between words', () => {
      expect(truncateWords('  a \n\t b   c  ', 2)).toBe('a b');
    });
  });
});

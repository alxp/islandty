import {
  getBaseModelName,
  getDisplayModelName,
  isPdfFile,
  resolveContentModel,
} from '../../src/islandty/lib/contentModels.js';

describe('content model resolution', () => {
  describe('isPdfFile', () => {
    test('detects PDF extensions case-insensitively', () => {
      expect(isPdfFile('Documents/file.pdf')).toBe(true);
      expect(isPdfFile('Documents/FILE.PDF')).toBe(true);
    });

    test('ignores query strings and fragments', () => {
      expect(isPdfFile('https://example.org/file.pdf?download=1')).toBe(true);
      expect(isPdfFile('/ocfl-files/1/v1/content/file.pdf#page=2')).toBe(true);
    });

    test('rejects non-PDF and missing paths', () => {
      expect(isPdfFile('Documents/file.xlsx')).toBe(false);
      expect(isPdfFile('Documents/file.pptx')).toBe(false);
      expect(isPdfFile('Documents/file.pdf.txt')).toBe(false);
      expect(isPdfFile('')).toBe(false);
      expect(isPdfFile(null)).toBe(false);
      expect(isPdfFile(undefined)).toBe(false);
    });
  });

  describe('getBaseModelName', () => {
    test('strips namespace prefixes and whitespace', () => {
      expect(getBaseModelName('islandora:Digital Document')).toBe('DigitalDocument');
      expect(getBaseModelName('Digital Document')).toBe('DigitalDocument');
    });

    test('returns an empty string for missing values', () => {
      expect(getBaseModelName(undefined)).toBe('');
      expect(getBaseModelName(null)).toBe('');
    });
  });

  describe('getDisplayModelName', () => {
    test('preserves spaces used by layout slugs', () => {
      expect(getDisplayModelName('Paged Content')).toBe('Paged Content');
      expect(getDisplayModelName('Publication Issue')).toBe('Publication Issue');
    });

    test('strips namespace prefixes', () => {
      expect(getDisplayModelName('islandora:Digital Document')).toBe(
        'Digital Document',
      );
    });
  });

  describe('resolveContentModel', () => {
    test('routes PDF Digital Documents to the PDF child model', () => {
      expect(
        resolveContentModel({
          field_model: 'Digital Document',
          file: 'Documents/Sample_PDF_file.pdf',
        }),
      ).toEqual({
        contentModel: 'PDFDocument',
        layoutName: 'PDF Document',
      });
    });

    test('keeps non-PDF Digital Documents generic', () => {
      for (const file of [
        'Documents/Sample_Excel_file.xlsx',
        'Documents/presentation.pptx',
        'Documents/notes.txt',
      ]) {
        expect(
          resolveContentModel({ field_model: 'Digital Document', file }),
        ).toEqual({
          contentModel: 'DigitalDocument',
          layoutName: 'Digital Document',
        });
      }
    });

    test('does not route other models by file extension', () => {
      expect(
        resolveContentModel({ field_model: 'Image', file: 'image.pdf' }),
      ).toEqual({
        contentModel: 'Image',
        layoutName: 'Image',
      });
    });

    test('keeps spaced model names intact for layout lookup', () => {
      expect(resolveContentModel({ field_model: 'Paged Content' })).toEqual({
        contentModel: 'PagedContent',
        layoutName: 'Paged Content',
      });
    });

    test('handles namespaced field_model values', () => {
      expect(
        resolveContentModel({
          field_model: 'islandora:Digital Document',
          file: 'file.PDF',
        }).contentModel,
      ).toBe('PDFDocument');
    });

    test('falls back to the default model for missing metadata', () => {
      expect(resolveContentModel({})).toEqual({
        contentModel: 'default',
        layoutName: '',
      });
      expect(resolveContentModel()).toEqual({
        contentModel: 'default',
        layoutName: '',
      });
    });
  });
});

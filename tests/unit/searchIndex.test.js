import fs from 'node:fs';
import path from 'node:path';
import * as islandtyHelpers from '../../src/_data/islandtyHelpers.js';

const outputRoot = path.resolve('tests/output/search-index');
const contentDir = path.join(outputRoot, 'test-content', '1');

const words = (count) =>
  Array.from({ length: count }, (_, index) => `word${String(index + 1).padStart(3, '0')}`);

const articleWith = (fields) => ({
  data: {
    item: {
      id: '1',
      title: 'Indexable Title',
      ...fields,
    },
  },
});

describe('searchIndex', () => {
  beforeAll(() => {
    fs.rmSync(outputRoot, { recursive: true, force: true });
    fs.mkdirSync(contentDir, { recursive: true });
    fs.writeFileSync(path.join(contentDir, 'full.txt'), words(600).join(' '));
    fs.writeFileSync(path.join(contentDir, 'hocr.txt'), words(600).join(' '));
    process.env.outputDir = outputRoot;
  });

  afterAll(() => {
    fs.rmSync(outputRoot, { recursive: true, force: true });
  });

  afterEach(() => {
    delete process.env.searchExcerptWordLimit;
  });

  test('defaults to the first 500 extracted words', () => {
    delete process.env.searchExcerptWordLimit;

    const result = islandtyHelpers.searchIndex(
      articleWith({ extracted: '/test-content/1/full.txt' }),
    );
    const indexed = JSON.parse(result);

    expect(indexed).toContain('word001');
    expect(indexed).toContain('word500');
    expect(indexed).not.toContain('word501');
    expect(indexed).not.toContain('word600');
  });

  test('honors searchExcerptWordLimit', () => {
    process.env.searchExcerptWordLimit = '50';

    const result = islandtyHelpers.searchIndex(
      articleWith({ extracted: '/test-content/1/full.txt' }),
    );
    const indexed = JSON.parse(result);

    expect(indexed).toContain('word050');
    expect(indexed).not.toContain('word051');
    expect(indexed).not.toContain('word500');
  });

  test('does not truncate hocr text', () => {
    process.env.searchExcerptWordLimit = '50';

    const result = islandtyHelpers.searchIndex(
      articleWith({ hocr: '/test-content/1/hocr.txt' }),
    );
    const indexed = JSON.parse(result);

    expect(indexed).toContain('word600');
  });

  test('continues indexing when an extracted file is missing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = islandtyHelpers.searchIndex(
      articleWith({
        title: 'Still Findable',
        extracted: '/test-content/1/missing.txt',
      }),
    );
    const indexed = JSON.parse(result);

    expect(indexed).toContain('Still Findable');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test('falls back to 500 when the limit is invalid', () => {
    process.env.searchExcerptWordLimit = 'not-a-number';

    const result = islandtyHelpers.searchIndex(
      articleWith({ extracted: '/test-content/1/full.txt' }),
    );
    const indexed = JSON.parse(result);

    expect(indexed).toContain('word500');
    expect(indexed).not.toContain('word501');
  });
});

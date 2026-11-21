# Plan: PDF Content Model — PDF.js Viewer, Text Extraction, and Search Excerpts

## Summary

Add a first-class PDF content model to Islandty for `field_model: Digital Document` items. The default CSV already contains one such row (id `11`, `Documents/Sample_PDF_file.pdf`, `field_viewer_override: PDF.js`) which currently falls back to the generic `DefaultContentModel` and renders with the generic `default-item.html` partial (no viewer). This plan adds:

1. **`DigitalDocument` content model** (`src/islandty/ContentModels/DigitalDocument.js`) whose ingest extracts the PDF's full text and stores it as `{basename}.extracted.txt` alongside the PDF (matching the existing Islandora naming convention).
2. **PDF.js inline viewer** on the object view page, built as a small Vite bundle following the existing Mirador pattern.
3. **Search excerpts**: the search index includes only the first N words (default 500, configurable via `.env`) of the PDF-extracted text, instead of the whole file.
4. **Full-text link** on the view page — the generated `.extracted.txt` is linked from the view (via the existing File Downloads table, which already lists the `extracted` field).
5. **Tests and a fixture PDF**, delivered incrementally in phases so each phase is independently testable with `npm test` (and manually with `npm start` where noted).

Text extraction and the browser viewer both use **pdfjs-dist** (Mozilla PDF.js) — one dependency, one text layer implementation, no external services.

## Current architecture (where this plugs in)

**Ingest** — `npm start` / `npm run production`:
1. `compileMirador` — Vite build of the Mirador bundle into `web/js/mirador.js`.
2. `node src/islandty/commands/readCSV.js` — for each CSV row, derives a content model class from `field_model` (`"Digital Document"` → `ContentModels/DigitalDocument.js`, whitespace stripped; missing files fall back to `default.js`), calls `contentModel.ingest(item, inputMediaPath, objectOutputDir)`, then `transformKeys()` writes a staging markdown file `src/islandty/staging/object/{id}.md`.
3. `npx gulp` — copies `lunr.min.js` and `vue.global.prod.js` from node_modules into `web/js`.
4. `npx eleventy` — builds `src/` → `web/`. Object pages render `layouts/content-item.html`, which picks the display partial via `getLayoutForContentModel(field_model)` → `slugify()` of the model name → `src/_includes/partials/{slug}.html`, falling back to `default-item.html`. For "Digital Document" that slug is `digital-document` (lowercase — we must name the partial exactly that for Linux/Docker portability).

**File copying** — models build a `filesMap` (`{ srcPath: destPath }`) and hand it to `storageHandler.copyFiles()` (FS or OCFL). For every source key equal to a configured file-type field value, the handler rewrites `item[field]` to the resulting web path. `extracted` is already configured as a file-type, downloadable field in `config/islandtyFieldInfo.json`, so a generated text file added to `filesMap` and assigned to `item.extracted` gets copied and web-pathed automatically, in both FS and OCFL modes.

**Search** — `lunr-index.njk` iterates all objects; the `{% searchIndex object %}` shortcode calls `searchIndex()` in `src/_data/islandtyHelpers.js`, which walks every field of `article.data.item` and, for the file fields `extracted` and `hocr`, reads the file from `path.join(process.env.outputDir, value)` and strips HTML. `eleventy.after` builds `web/index.json` (lunr) from the raw JSON. `search.liquid` is the Vue + lunr search page.

## Design decisions

| Decision | Choice | Why |
|---|---|---|
| Extraction library | `pdfjs-dist` (^5) in Node | Same library as the viewer; text layer via `getTextContent()`; no native deps; project runs Node 26 which is well supported. Fallback to the `legacy` build entry if the modern build misbehaves in Node. |
| Where extraction happens | At **ingest**, in `DigitalDocument.ingest()` | Full text lands in the object's storage (OCFL object or FS dir) next to the PDF, exactly like Islandora's pre-extracted files do today; view page and search index only ever read static files. |
| Search excerpt | Truncate at **index time** in `searchIndex()` for the `extracted` field, driven by `searchExcerptWordLimit` | Keeps the full text file intact for download/viewing, requires no second file, and is a small pure-function change with easy unit tests. (Alternative — writing a separate excerpt file at ingest — rejected as more moving parts for no user-visible benefit.) |
| Viewer | `PDFViewer` from `pdfjs-dist/web/pdf_viewer.mjs`, bundled with Vite into `web/js/pdf-viewer.js`; worker copied from node_modules by gulp | Mirrors the established Mirador bundle pattern; no CDN dependency (works in Docker/offline); no need for the full prebuilt viewer.html + toolbar asset tree. |
| Model file name | `DigitalDocument.js` | `readCSV.js` computes `field_model.split(':').pop().replace(/\s+/g, '')` → `DigitalDocument`. |
| Partial file name | `src/_includes/partials/digital-document.html` | `getLayoutForContentModel` looks up `partials/digital-document.html` (slugified). Using the exact lowercase slug is the only name that works on case-sensitive filesystems (Linux/Docker). |
| Generated text file name | `{pdfBasename}.extracted.txt` (e.g. `Sample_PDF_file.pdf.extracted.txt`) | Matches the Islandora/Islandora Workbench convention already present in the demo CSV, keeping URLs stable. |
| Env var | `searchExcerptWordLimit=500` (camelCase, matching most existing vars) | Default 500 per requirement; applied to the `extracted` field at index time. |

## Environment variables

- **New**: `searchExcerptWordLimit` — maximum number of words from `extracted` text to include in the search index. Default `500` when unset. Add to `.env`, `sample.env`, `production.env`, and document in `docs/configuration.md` and README.

## Phases

Each phase ends with a green `npm test` run and, where noted, a manual check. Work is ordered so the site keeps building at every step.

---

### Phase 0 — Fixture PDF generator

Create a small, deterministic test PDF for `tests/fixtures/media/`.

**Work:**
1. Add devDependency `pdf-lib` (pure JS, no build scripts — safe under the repo's `allowScripts` policy).
2. Write `tests/fixtures/scripts/generate-sample-pdf.mjs`: generates `tests/fixtures/media/sample.pdf` — 2 pages, ~700 whitespace-separated tokens of the form `token001 … token700`, plus a few realistic sentences. Deterministic content matters: tests assert that `token001`–`token500` are indexed and `token600`/`token700` are not.
3. Run the script once and commit the generated `sample.pdf` binary (the script stays for regeneration).

**Test:** `npm test` — existing suite still green (no behavior changed yet).

---

### Phase 1 — PDF text extraction library

**Work:**
1. Add runtime dependency `pdfjs-dist@^5`.
2. Create `src/islandty/lib/PDFText.js`:
   - `async extractFullText(pdfPath)` — loads the PDF with `getDocument({ data })`, iterates pages with `getTextContent()`, joins text items into readable page text (newlines between pages). Throws on unreadable/corrupt PDFs so callers can decide how to degrade.
   - `truncateWords(text, maxWords)` — returns the first `maxWords` whitespace-separated words joined with single spaces; handles empty/undefined input.
3. Write `tests/unit/PDFText.test.js`:
   - extracts text from `tests/fixtures/media/sample.pdf`; asserts `token001` and a later token (e.g. `token400`) are present, and text spans both pages.
   - `truncateWords('a b c', 2)` → `'a b'`; limit larger than text returns whole text; empty input → `''`.

**Test:** `npm test` — new extraction tests pass, existing suite green.
**Manual:** optional — `node -e` one-liner extracting `sample.pdf` text to eyeball output.

---

### Phase 2 — `DigitalDocument` ingest model

**Work:**
1. Create `src/islandty/ContentModels/DigitalDocument.js` extending `DefaultContentModel`:
   - Override `buildFilesList()` to exclude the `extracted` field from CSV-driven copying (we generate our own; a stale or missing CSV-referenced file must not fail or shadow ingest).
   - Override `ingest(item, inputMediaPath, outputDir)`:
     a. Copy the PDF (and any other configured file fields such as `thumbnail`) plus metadata, as the default model does.
     b. Locate the source PDF (`path.join(process.env.inputMediaPath, item.file)`); on success, `extractFullText()` → write to a temp dir (`os.tmpdir()/islandty-pdf/{uuid}/`), name `{basename}.extracted.txt`.
     c. Add the temp file to `filesMap` with dest `{basename}.extracted.txt`, set `item.extracted = tempPath` so `storageHandler.copyFiles()` rewrites it to the web path in both FS and OCFL modes.
     d. On extraction failure (corrupt PDF, scanned PDF with no text layer): log a warning, set `item.extracted = ''` (never leave the stale CSV path behind), and continue — one bad PDF must not break the site build.
     e. Delete the temp dir after copying (in a `finally`), alongside `storageHandler.cleanup()`.
2. Create fixture CSV `tests/fixtures/csv/pdf.csv`:
   ```csv
   id,field_model,title,file
   pdf-1,Digital Document,Fixture PDF,sample.pdf
   ```
3. Write `tests/unit/DigitalDocument.test.js` (mirrors the env-setup style of `islandtyHelpers.test.js`; sets `ocfl=false`, `outputDir=tests/output`, `inputMediaPath` → absolute `tests/fixtures/media`, `contentPath=test-content`):
   - ingest copies `sample.pdf` into `tests/output/test-content/pdf-1/`.
   - generated `tests/output/test-content/pdf-1/sample.pdf.extracted.txt` exists and contains `token001`.
   - `item.extracted` equals the web path `/test-content/pdf-1/sample.pdf.extracted.txt`.
   - CSV-supplied `extracted` value is ignored (no ENOENT) and no temp files remain.
   - corrupt/empty PDF: ingest still succeeds, PDF copied, `item.extracted === ''`, no throw.
4. Add a `PDFText`-based smoke check that `getLayoutForContentModel` resolution works end-to-end later (Phase 4 covers layout).

**Test:** `npm test` — model tests pass.
**Manual (first site-level check):** run the real ingest against the fixture with a temporary env override —
```sh
dataFileName=tests/fixtures/csv/pdf.csv inputMediaPath=tests/fixtures/media ocfl=false npm start
```
then confirm `web/test-content`? — note: with the default `contentPath=islandora/object` the page is `http://localhost:8080/islandora/object/pdf-1/` (renders as default item for now; the extracted txt file exists on disk under `web/`). Confirm the generated txt is served and the File Downloads table lists "Extracted Text".

---

### Phase 3 — Search excerpt (first N words)

**Work:**
1. In `src/_data/islandtyHelpers.js` `searchIndex()`:
   - Read the word limit: `const limit = parseInt(process.env.searchExcerptWordLimit, 10) || 500;`
   - For the `extracted` field, after `stripHtml(...)`, apply `truncateWords(text, limit)` (imported from `src/islandty/lib/PDFText.js`). `hocr` stays untouched.
   - Wrap the `readFileSync` for extracted/hocr files in try/catch: log a warning and index nothing for that field if the file is missing (fixes a pre-existing landmine where any dangling `extracted` path crashes the build — now reachable via corrupt-PDF items from Phase 2).
2. Add `searchExcerptWordLimit=500` to `.env`, `sample.env`, `production.env` (commented explanation).
3. Extend `tests/unit/islandtyHelpers.test.js` (or a new `searchIndex.test.js`):
   - Build a fake article whose `data.item.extracted` points at a fixture txt with 600 numbered words under `tests/output`; assert indexed JSON contains `word001`–`word500` and **not** `word501`/`word600`.
   - Set `process.env.searchExcerptWordLimit = '50'` → assert boundary at 50; restore env in `afterEach`.
   - Missing file → returns gracefully (no throw), indexes remaining fields.
   - Assert the default is 500 when the env var is unset.

**Test:** `npm test`.
**Manual:** after Phase 4's viewer, the search page check below covers this end-to-end.

---

### Phase 4 — View partial + PDF.js inline viewer bundle

**Work:**
1. Create `src/js/pdf-viewer-entry.js` — self-invoking IIFE:
   - imports `getDocument, GlobalWorkerOptions` from `pdfjs-dist/build/pdf.mjs` and `PDFViewer, EventBus, PDFLinkService` from `pdfjs-dist/web/pdf_viewer.mjs`.
   - sets `GlobalWorkerOptions.workerSrc` from a `data-pdf-worker-src` attribute (fallback `/js/pdf.worker.min.mjs`).
   - for each `[data-pdf-src]` container: constructs `EventBus` → `PDFLinkService` → `PDFViewer({ container, eventBus, linkService })`, loads the document, `setDocument(doc)` + `linkService.setDocument(doc, null)`.
2. Create `vite.pdf.config.js` mirroring `vite.mirador.config.js` (no React plugin): lib build, entry `src/js/pdf-viewer-entry.js`, IIFE, out `web/js/pdf-viewer.js`. Add npm script `"compilePdfViewer": "npx vite build --config vite.pdf.config.js"` and chain it into `start` and `production` (right after `compileLocalMirador`).
3. Extend `gulp-tasks/javascript.js` with a `pdfjs` task copying `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` → `{outputDir}/js/pdf.worker.min.mjs` (export it in the task array).
4. Create `src/_includes/partials/digital-document.html`:
   - Viewer container: `<div class="pdf-viewer" data-pdf-src="{{ file | url }}" data-pdf-worker-src="{{ '/js/pdf.worker.min.mjs' | url }}">`
   - Fallback link: "Open the PDF in a new tab" (`<a href="{{ file | url }}" target="_blank">`) for no-JS/no-bundle cases.
   - Include `partials/metadata.html` and `partials/file-downloads.html` (the latter already links the generated `extracted` txt via the "Extracted Text" field — satisfies the "txt linked on the view page" requirement).
   - Load `<script src="{{ '/js/pdf-viewer.js' | url }}">`.
5. Small CSS block in `src/_includes/css/page.css` for `.pdf-viewer` (page margins/borders, width) — no need to copy pdf.js's `pdf_viewer.css` + icon assets since we don't use its toolbar UI.
6. Extend the `getLayoutForContentModel` describe in `tests/unit/islandtyHelpers.test.js`: `'Digital Document'` → `'partials/digital-document.html'`.

**Test:** `npm test` (layout test). No automated browser test — manual check:
**Manual:** `npm start` with the real demo CSV, open `http://localhost:8080/islandora/object/11/`:
- PDF renders inline page by page (page navigation via browser scroll; fit-to-width via container width).
- "Open the PDF in a new tab" works; File Downloads lists Original File, Thumbnail, and **Extracted Text** (the txt generated by ingest, not the pre-existing demo file).
- With `dataFileName=tests/fixtures/csv/pdf.csv inputMediaPath=tests/fixtures/media npm start`: search page finds a word within the first 500 extracted words of `sample.pdf` and does **not** find a word that appears only after word 500; the pdf-1 page shows the viewer and the full-text link.

---

### Phase 5 — Integration test + docs

**Work:**
1. Integration test `tests/integration/readCsvPdf.test.js` (or under `tests/unit/` with the existing conventions):
   - Sets env: `dataFileName` → absolute `tests/fixtures/csv/pdf.csv`, `inputMediaPath` → absolute `tests/fixtures/media`, `ocfl=false`, `outputDir=tests/output`, `contentPath=test-content`, `stagingDir=tests/output/staging`, `CSVOverrideFieldInfo=false`, and calls `readCSV.main()`.
   - **Snapshot/restore `config/mergedIslandtyFieldInfo.json`** around the call — `readCSV.main()` rewrites it and tests must not modify tracked files.
   - Asserts: staging file `tests/output/staging/object/pdf-1.md` exists; its frontmatter contains `file: /test-content/pdf-1/sample.pdf` and `extracted: /test-content/pdf-1/sample.pdf.extracted.txt`; the txt exists on disk; the PDF copied.
2. Docs: update `docs/architecture.md` step list (PDF.js viewer compile step), `docs/configuration.md` and README env var section with `searchExcerptWordLimit`; note the new content model + viewer in README's supported models list if present.

**Test:** `npm test` — full suite green, including the integration test.
**Final manual:** `npm start` with demo CSV (object 11) and with fixture CSV; confirm all of Phase 4's checks still pass, plus `npm run production` builds cleanly.

---

## Files created / modified

**Created:**
- `src/islandty/ContentModels/DigitalDocument.js` — ingest model (copy PDF, extract full text, generate `.extracted.txt`)
- `src/islandty/lib/PDFText.js` — `extractFullText()` / `truncateWords()`
- `src/_includes/partials/digital-document.html` — view partial (PDF.js viewer + full-text link)
- `src/js/pdf-viewer-entry.js` — viewer mount script (Vite entry)
- `vite.pdf.config.js` — viewer bundle build config
- `tests/fixtures/scripts/generate-sample-pdf.mjs` — fixture generator
- `tests/fixtures/media/sample.pdf` — committed fixture PDF (~700 deterministic words, 2 pages)
- `tests/fixtures/csv/pdf.csv` — fixture CSV row for a Digital Document item
- `tests/unit/PDFText.test.js`, `tests/unit/DigitalDocument.test.js`, integration test file

**Modified:**
- `package.json` — deps: `pdfjs-dist`, devDep: `pdf-lib`; scripts: `compilePdfViewer`, chained into `start`/`production`
- `src/_data/islandtyHelpers.js` — `searchIndex()` truncates `extracted` to `searchExcerptWordLimit` words; graceful missing-file handling
- `gulp-tasks/javascript.js` — copy `pdf.worker.min.mjs` to `web/js`
- `src/_includes/css/page.css` — minimal `.pdf-viewer` styles
- `.env`, `sample.env`, `production.env` — `searchExcerptWordLimit=500`
- `tests/unit/islandtyHelpers.test.js` — layout + searchIndex cases
- `docs/architecture.md`, `docs/configuration.md`, `README.md` — docs

**No changes needed:** the default CSV (`demo_objects.csv` / `islandora_demo_objects` row id 11) already declares `field_model: Digital Document`, `file: Documents/Sample_PDF_file.pdf`, and `field_viewer_override: PDF.js` — verify the row works as-is during Phase 4. (`field_viewer_override` remains informational; layout selection is by content model, as with all other models.)

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| pdfjs-dist modern build issues in Node (DOMMatrix etc.) | Node 26 is well beyond the supported floor; if problems arise, switch imports to `pdfjs-dist/legacy/build/pdf.mjs`. Verify first in Phase 1 before building on it. |
| Browser support for pdfjs-dist v5 (modern syntax) | Pin to v4 + legacy build if the target browsers are old; check in the Phase 4 manual test. |
| Vite bundling quirks with pdf.js workers | Worker is not bundled — copied as a static file by gulp and pointed to at runtime via `data-pdf-worker-src`, so no worker-plugin issues. |
| OCFL re-ingest of a generated temp file | OCFL handler compares digests; the generated txt is imported like any file and version-bumped only when content changes. |
| Scanned PDFs (no text layer) | Extraction yields empty text; model logs a warning, clears `extracted`, and continues — search falls back to metadata. OCR is out of scope. |
| Corrupt PDF breaking the whole site build | Ingest degrades gracefully (Phase 2); `searchIndex` no longer throws on missing extracted files (Phase 3). |
| Integration test overwriting `config/mergedIslandtyFieldInfo.json` (a `readCSV.main()` side effect) | Snapshot and restore the file around the test. |
| Large PDFs slowing the build | Only the first `searchExcerptWordLimit` words enter the index (lunr index smaller than today's whole-file behavior); extraction itself is one pass at ingest. |

## Out of scope

- OCR for scanned PDFs (would need tesseract or an external service).
- A full PDF.js toolbar UI (page nav, zoom buttons) — inline scrollable rendering + native browser controls for now; the toolbar can be added later on top of the same bundle.
- Honoring `field_viewer_override` as a code-level signal (content-model layout selection already covers it).
- Copying `fits` files (not part of the PDF model requirements).

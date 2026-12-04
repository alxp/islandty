# Changelog

All notable changes to Islandty are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.4.0] - 2026-12-04

### Added

- `npm run doctor`, which checks Node/npm, Sharp's JPEG 2000 and IIIF tiling
  support, the system libvips/`pkg-config` setup, and the `.env` configuration.
  `npm run doctor -- --strict` turns warnings into failures.
- `npm run build:sharp`, a wrapper around Sharp's source build that resolves
  Homebrew keg-only pkg-config paths, enforces libvips 8.18.8 or newer, and
  verifies native JP2 decoding and tiling afterwards.
- `docs/jp2.md`, covering native versus WASM JP2 decoding, libvips builds on
  macOS and Linux, verification, testing, and troubleshooting.
- JP2 tests for the WASM OpenJPEG fallback, decoder selection, thumbnail
  generation, and tiling, plus `npm run test:jp2` to require native JP2 support.
- `patch-package` in `postinstall` with a `node-gyp` 13.1.0 patch so installs
  work with `tar` 8 on current Node releases.

### Changed

- `mirador-textoverlay` is installed from npm (`^1.1.1`) instead of cloned from
  Git; the vendor clone, custom Vite alias, and container `vendor/` mount were
  removed.
- The Docker image now uses Node 26.14 on Alpine 3.24 and builds libvips 8.19.0
  from source with a checksum and release build settings. `npm run build:sharp`
  verifies the result during the image build.
- Sharp is pinned to 0.35.6, `glob` is updated to 14.0.7, and `node-gyp` 13.1.0
  and `tar` 8.1.1 are enforced through overrides.
- JP2 thumbnails use biiif's `readImage` decoder abstraction, so thumbnails work
  with either native OpenJPEG or the WASM fallback.
- README installation and JP2 material was reorganized, with JP2 details moved
  to `docs/jp2.md`.

### Fixed

- Native Sharp/JP2 builds on macOS no longer fail when Homebrew's keg-only
  libarchive is not on `PKG_CONFIG_PATH`.
- Test runs are isolated from a developer's `.env`, so local settings no longer
  override the test fixtures.
- Docker builds copy both Vite configs and verify JP2/tiling support up front,
  instead of failing later at runtime.

## [2.3.2] - 2026-11-28

### Security

- Updated `pdfjs-dist` to 6.5.438 to address GHSA-hq66-cqwq-w95j, an
  arbitrary JavaScript execution issue when opening a malicious PDF.
- Updated `glob` to 14.0.6, which uses patched `minimatch` 11.0.9, addressing
  GHSA-3g3m-2fjr-6pw4 and GHSA-g3hv-75wg-m249. `npm audit` is now clean.

## [2.3.1] - 2026-11-28

### Fixed

- OCFL ingest now detects unchanged objects correctly and skips the update
  instead of logging a misleading “Updated OCFL object” message and entering a
  no-op transaction on every run. Unchanged objects now produce no message.

## [2.3.0] - 2026-11-28

### Added

- PDF support for Digital Document objects, including a `PDFDocument` child
  content model, text extraction to `<pdf name>.extracted.txt`, an inline
  PDF.js viewer, and extracted-text search excerpts.
- `searchExcerptWordLimit` setting (default 500) to limit how much extracted
  PDF text enters the Lunr search index.
- PDF.js viewer build step and PDF.js worker copied into the generated site.
- Deterministic PDF test fixture and unit/integration coverage for extraction,
  model resolution, and generic versus PDF Digital Documents.

### Changed

- Digital Documents are now split into the generic `DigitalDocument` model and
  the `PDFDocument` child. PDFs are selected automatically from the file
  extension; XLSX, PPTX, and other formats use the default-like generic model
  and no longer attempt PDF extraction or show the PDF viewer.
- Added `pdfjs-dist` as a runtime dependency and `pdf-lib` as a development
  dependency. `npm start` and `npm run production` now compile the PDF viewer.

### Fixed

- Search indexing no longer fails when an extracted-text or hOCR file is
  missing; the field is skipped with a warning instead.

## [2.1.1] - 2026-11-27

### Fixed

- IIIF thumbnails are now generated at the intended size and given `width`,
  `height`, and `format` values in the manifest when `serverHost` or
  `pathPrefix` includes a deployment base path. Previously the enhancement
  step looked for images under `outputDir` plus the public URL path, so it
  silently skipped every thumbnail on those deployments.
- The macOS build instructions now document the keg-only Homebrew `libarchive`
  pkg-config path needed when compiling Sharp against system libvips.

### Changed

- Updated `sharp` to 0.35.5 for JPEG 2000 support, along with `@alxp/biiif`
  2.2.0, `mirador-textoverlay` 1.1.1, and MUI 9.

[2.4.0]: https://github.com/alxp/islandty/releases/tag/2.4.0
[2.3.2]: https://github.com/alxp/islandty/releases/tag/2.3.2
[2.3.1]: https://github.com/alxp/islandty/releases/tag/2.3.1
[2.3.0]: https://github.com/alxp/islandty/releases/tag/2.3.0
[2.1.1]: https://github.com/alxp/islandty/releases/tag/2.1.1

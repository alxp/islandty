# Changelog

All notable changes to Islandty are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[2.1.1]: https://github.com/alxp/islandty/releases/tag/v2.1.1

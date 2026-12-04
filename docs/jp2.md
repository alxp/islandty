# JPEG 2000 (JP2) support

Islandty can serve JP2 page images in two ways:

- **WASM fallback (default).** Sharp's prebuilt libvips is compiled with
  `-Dopenjpeg=disabled`, so it cannot decode JP2. When that happens Islandty
  falls back to a WASM build of OpenJPEG (via
  [`@alxp/biiif`](https://github.com/alxp/biiif)) and feeds the decoded pixels
  to Sharp. This requires no extra setup, but it is slower and may not handle
  every JP2 encoding (for example, some 4-component files).
- **Native support (optional, faster).** Sharp can be compiled against a
  system libvips that includes OpenJPEG. This is recommended for production
  and is what `npm run test:jp2` requires.

Neither option affects TIFF images.

## Building Sharp against system VIPS

Sharp needs libvips **8.18.8 or newer**, and that libvips must itself have been
built with OpenJPEG. The 8.18.8 floor is a hard compile-time `#error`, not a
warning.

Since sharp 0.35, `npm install` no longer performs this compilation. After
installing a suitable libvips, build Sharp against it explicitly:

```shell
npm run build:sharp
```

`npm run build:sharp` is a wrapper around `npm explore sharp -- npm run build`.
It finds the right `PKG_CONFIG_PATH` (including Homebrew's keg-only packages),
refuses to build against libvips older than 8.18.8, and verifies afterwards
that Sharp can decode JP2 and write IIIF tile pyramids. Use it rather than
calling Sharp's build directly.

Sharp locates system libvips via `pkg-config --modversion vips-cpp`, and the
resulting binary takes precedence over Sharp's own JP2-less prebuilt. Set
`SHARP_FORCE_GLOBAL_LIBVIPS=1` to skip the version check.

### macOS via Homebrew

```shell
brew install vips libarchive
npm run build:sharp
```

Homebrew's `libarchive` is keg-only (macOS ships its own copy), so
`libarchive.pc` is not placed on pkg-config's default search path. libvips'
`vips.pc` lists it under `Requires.private`, which makes a bare
`npm explore sharp -- npm run build` fail with:

```text
Package libarchive was not found in the pkg-config search path.
Package 'libarchive', required by 'vips', not found
```

`npm run build:sharp` adds `$(brew --prefix libarchive)/lib/pkgconfig`
automatically. To reproduce what it does by hand:

```shell
PKG_CONFIG_PATH="$(brew --prefix libarchive)/lib/pkgconfig" \
  npm explore sharp -- npm run build
```

### Linux

Most distributions ship a VIPS devel package built with OpenJPEG, but most are
older than Sharp 0.35.6's 8.18.8 floor and so will fail the version check
(versions as of December 2026):

| Distribution | libvips | New enough? |
| --- | --- | --- |
| Alpine 3.20 / 3.21 / 3.22 / 3.23 / 3.24 | 8.15.2 / 8.15.3 / 8.16.1 / 8.17.3 / 8.18.2 | no |
| Debian bookworm / trixie | 8.14.1 / 8.16.1 | no |
| Debian sid | 8.19.0 | yes |
| Ubuntu 26.04 | 8.18.0 | no |

Alpine 3.25 (currently RC) ships 8.19.0 and is the first stable-release target
that will not need a source build once it is final.

On a distribution new enough, the devel packages are all you need:

```shell
apt-get install -y libvips-dev libarchive-dev pkg-config
npm run build:sharp
```

`npm run build:sharp` behaves the same on Linux; the Homebrew-specific
directory search only applies on macOS.

Otherwise, build libvips from source with `-Dopenjpeg=enabled`. Two things are
easy to miss:

- The `-Dcplusplus=true` flag — Sharp detects a system libvips by running
  `pkg-config --modversion vips-cpp`. Without it Sharp silently falls back to
  its own JP2-less binary.
- The libarchive development headers — without them, tile generation fails at
  runtime with `VipsOperation: class "dzsave" not found` even though JP2
  decoding works.

The [Dockerfile](../Dockerfile) contains a complete, working source build you
can copy from, and [docker.md](docker.md) explains the Docker image.

## Verifying JP2 support

`npm run doctor` reports whether Sharp can decode JP2, write IIIF tile
pyramids, and find libvips for future rebuilds.

For a minimal check without the extra diagnostics:

```shell
node -e "const s=require('sharp');console.log(s.versions.vips, s.format.jp2.input.file)"
```

You want a version >= 8.18.8 and `true`. If Sharp reports an older libvips
(for example, the bundled 8.18.7) or `jp2` is `false`, it is still using its
bundled, JP2-less binary and the build step above has not taken effect.

## Testing

`npm test` exercises JP2 processing with either decoder: native Sharp when it
was built against a JP2-capable libvips, or the WASM fallback with the stock
prebuilt Sharp.

To additionally require native JP2 support — for example in CI, after
`npm run build:sharp` — run:

```shell
npm run test:jp2
```

That command sets `REQUIRE_JP2=1` and fails with an explanatory error if Sharp
was not built against a JP2-capable libvips.

## Troubleshooting

### `Package 'libarchive', required by 'vips', not found` while building sharp

This is the macOS keg-only libarchive issue described above.

```shell
brew install vips libarchive
npm run build:sharp
```

### `VipsOperation: class "dzsave" not found`

libvips was built without libarchive, so it cannot write tile pyramids. Install
the development headers and rebuild:

```shell
brew install libarchive                    # macOS
sudo apt-get install -y libarchive-dev     # Debian/Ubuntu
npm run build:sharp
```

### `npm run doctor` says native JPEG 2000 support is not available

Sharp is using its bundled libvips, which is compiled with OpenJPEG disabled.
Islandty can still run with its WASM JP2 fallback, and `npm test` exercises
that fallback. `npm run build:sharp` is needed for native support (and for
`npm run test:jp2`). After installing a JP2-capable libvips, run:

```shell
npm run build:sharp
```

### JP2 support disappeared after `npm install`

`npm install` can replace a locally built Sharp with its prebuilt binary. Run
`npm run build:sharp` again after dependency changes; `npm run doctor` will
confirm whether it took effect.

## See also

- [Sharp installation instructions](https://sharp.pixelplumbing.com/install)
- [Islandty README](../README.md)

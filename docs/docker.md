# Islandty Docker Container

This project includes Dockerfile and docker-compose.yml files in the top-level directory. If you're having trouble running the
node.js application directly, running it in
Docker is an option.

The output is generated in a bind-mounted volume
which can then be served by any web server software.

The src folder is also bind-mounted so you can edit files and
Eleventy's watch process will pick up the changes
automatically while it's running.

## Building

The environment overrides in the docker-compose.yml file
are set up to work with the same default paths as the .env file in the project,
i.e., the input folder is "islandora_demo_objects" in the parent
directory of this project, and the CSV
input file is located inside that folder.

If you are using custom input data, just update the same paths in docker-compose.yml.

`docker-compose.yml` injects the project `.env` at container start via
`env_file`, so it is no longer baked into the image. Copy `sample.env` to `.env`
before running the container if you haven't already; `docker compose` will fail
if the file is missing.

Build the docker image:

```shell
docker compose build
```

This builds for your host architecture. To target a specific platform
explicitly:

```shell
docker buildx build --platform linux/amd64 -t islandty .   # Intel/AMD64
docker buildx build --platform linux/arm64 -t islandty .   # Apple silicon/ARM64
```

At this stage I haven't published an 'official' docker image.
This is because you're likely to be making customizations
to the image for your own site.

### Running as a non-root user

The image runs as the unprivileged `node` user. Compose sets the runtime UID/GID
to `${HOST_UID:-1000}:${HOST_GID:-1000}` so the bind-mounted `config/`, `src/`,
and `web/` directories stay writable. If your host UID/GID are not 1000, set them
before running compose:

```shell
HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose up
```

The container's `HOME` is set to `/tmp` so npm's cache and logs work for any UID.

### What needs a rebuild, and what doesn't

Only some of the project is baked into the image. The rest is bind-mounted by
docker-compose.yml, so edits on the host are visible inside the container
immediately.

Picked up while the container runs:

- `src/` — Eleventy's watch rebuilds the site. Changes under `src/images/` are
  handled by the gulp watch instead.

Bind-mounted, but read at startup — restart the container
(`docker compose restart`) rather than rebuilding:

- `config/` — `site.json` and the field config
- the input data folder, `../islandora_demo_objects` by default

`web/` is bind-mounted too, but as the generated output: it is written by the
container and persists on the host, so you don't need to do anything to pick up
changes there.

Require a rebuild (`docker compose build`), because they are copied into the
image:

- `eleventy.config.js`, `.eleventyignore`
- `gulpfile.js` and `gulp-tasks/`
- `vite.mirador.config.js` and `vite.pdf.config.js`
- `scripts/` — used by `npm run doctor` and `npm run build:sharp`
- `package.json` and `package-lock.json` — any dependency change, since
  `node_modules` lives in the image
- `patches/` — the node-gyp/tar compatibility patch applied during `npm ci`
- `docker/linux/*.sh` and the Dockerfile itself

### Why the first build is slow

The image compiles libvips from source, which adds a couple of minutes to a
cold build. This is unavoidable if you need native JP2 support (the WASM
fallback works without it, but is slower): Sharp's prebuilt
libvips is compiled with `-Dopenjpeg=disabled`, Alpine 3.24 ships libvips 8.18.2
(below Sharp 0.35.6's 8.18.8 floor), and Alpine 3.25 — the first release with
8.19.0 — is still at 3.25.0_rc2. See the comments in the Dockerfile for the full
reasoning. Rebuilds reuse the cached layer, so you only pay this once unless you
change the libvips version. Once Alpine 3.25.0 is stable, the source build can be
replaced with `apk add vips-dev`.

The libvips version is a build argument, should you need to move it:

```shell
docker compose build --build-arg VIPS_VERSION=8.19.0
```

A `.dockerignore` keeps the generated `web/` output, `node_modules`, `.git`, and
environment files out of the build context. Without it the context is several
gigabytes and every build spends a long time uploading it to the daemon.

## Building Your Islandty Site

After building the image, running ```docker compose up``` will build the
site out of the input CSV and content files, and serve the site using
npm's built-in web server on port 8080.

Once the build finishes, the site will be visible at:

http://localhost:8080/

And output will be written to the output
folder, 'web/' by default.

## Verifying JP2 support

To confirm the image can decode JP2 and write tile pyramids, run the same
check as a local checkout:

```shell
docker compose run --rm islandty npm run doctor
```

Or for just the Sharp version:

```shell
docker compose run --rm islandty node -e \
  "const s=require('sharp');console.log(s.versions.vips, s.format.jp2.input.file)"
```

This should print a libvips version of 8.19.0 and `true`. See
[jp2.md](jp2.md) for native JP2/VIPS details and troubleshooting.

Note that ingest **skips** objects that already have up-to-date OCFL state in
the bind-mounted `web/` directory. If you are testing whether image processing
actually works, point the output somewhere empty so there is nothing to skip —
otherwise a broken pipeline can look like it succeeded:

```shell
docker compose run --rm -e outputDir=/tmp/fresh -e stagingDir=/tmp/fresh-staging \
  islandty sh -c "mkdir -p /tmp/fresh /tmp/fresh-staging && node src/islandty/commands/readCSV.js"
```

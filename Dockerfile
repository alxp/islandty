FROM node:26.14.0-alpine3.24 AS build
ARG TARGETPLATFORM
ARG VIPS_VERSION=8.19.0
ARG VIPS_SHA256=a2eb91459bd12bbe25c5a76e186efb410f56291bec4b8939a40f80228c153464

WORKDIR /islandty

# libvips must be built from source to get native JPEG 2000 support, which
# this project uses for its archival page images (the WASM fallback is slower
# and may not handle every JP2 encoding):
#   * sharp's own prebuilt libvips is compiled with -Dopenjpeg=disabled, so no
#     released sharp/platform combination can decode JP2.
#   * Alpine 3.24's vips package DOES have JP2 but ships 8.18.2, below sharp
#     0.35.6's >=8.18.8 floor; that floor is a hard #error in sharp's
#     src/common.h, not an advisory check.
#   * Alpine 3.25 ships vips 8.19.0 but is still at 3.25.0_rc2, so it is not a
#     stable base yet. Revisit it once 3.25.0 and a node:*-alpine3.25 image exist.
# 8.19.0 matches the Homebrew libvips used on the macOS dev host.
# -Dcplusplus=true is REQUIRED: sharp detects a global libvips by running
# `pkg-config --modversion vips-cpp`, and silently falls back to its
# JP2-less prebuilt binary if that lookup fails.
# libarchive-dev is required for dzsave (the DeepZoom tile-pyramid writer that
# biiif drives); libvips moved dzsave from libgsf to libarchive, and without it
# tiling fails at runtime with: VipsOperation: class "dzsave" not found.
RUN apk add --no-cache git build-base python3 curl meson ninja pkgconf \
      glib-dev expat-dev libffi-dev zlib-dev openjpeg-dev jpeg-dev \
      libpng-dev tiff-dev libwebp-dev libexif-dev lcms2-dev \
      libarchive-dev orc-dev \
 && curl -fsSL --retry 3 "https://github.com/libvips/libvips/releases/download/v${VIPS_VERSION}/vips-${VIPS_VERSION}.tar.xz" \
      -o /tmp/vips.tar.xz \
 && echo "${VIPS_SHA256}  /tmp/vips.tar.xz" | sha256sum -c - \
 && tar xJf /tmp/vips.tar.xz -C /tmp \
 && meson setup /tmp/vips-${VIPS_VERSION}/build /tmp/vips-${VIPS_VERSION} \
      --prefix=/usr/local --buildtype=release \
      -Dopenjpeg=enabled -Dcplusplus=true \
      -Dintrospection=disabled -Dmodules=disabled -Ddocs=false -Dexamples=false \
 && ninja -C /tmp/vips-${VIPS_VERSION}/build \
 && ninja -C /tmp/vips-${VIPS_VERSION}/build install \
 && rm -rf /tmp/vips-${VIPS_VERSION} /tmp/vips.tar.xz

# Install the lockfile-pinned dependencies after libvips so package changes do
# not invalidate the expensive vips layer. Node 26 ships npm 11, which satisfies
# mirador-textoverlay's engines.npm >=11.0.0 requirement.
COPY package.json package-lock.json ./
# patch-package applies patches/node-gyp+13.1.0.patch during npm ci so node-gyp
# can extract Node headers with tar 8 (a security fix). The patch must be present
# before dependencies are installed.
COPY ./patches ./patches
COPY docker/linux/ /islandty/installer/linux
COPY ./scripts ./scripts
ENV SHARP_FORCE_GLOBAL_LIBVIPS=1 \
    PKG_CONFIG_PATH=/usr/local/lib/pkgconfig
RUN /islandty/installer/$TARGETPLATFORM.sh

COPY ./gulp-tasks/ /islandty/gulp-tasks/
COPY gulpfile.js /islandty/
COPY eleventy.config.js /islandty/
COPY .eleventyignore /islandty/
COPY vite.mirador.config.js /islandty/
COPY vite.pdf.config.js /islandty/

# The Vite builds write temporary config files next to vite.mirador.config.js
# and vite.pdf.config.js. Make the workdir writable by the runtime UID without
# making the image files themselves writable.
RUN chmod 1777 /islandty

# The dev container runs as the unprivileged node user. Compose overrides the
# UID/GID to match the host so the config/, src/, and web/ bind mounts remain
# writable. .env is supplied at runtime via compose env_file and never baked in.
USER node

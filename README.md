# Islandty

Islandty builds a static web site from a CSV or Google Sheets document input file formatted for [Islandora Workbench](https://github.com/mjordan/islandora_workbench), built on the
[Eleventy](https://www.11ty.dev) platform.

So if you use Islandora Workbench with Islandora,
you can use the same input files to generate a static website.

## Features

- OCFL - All objects are stored as single OCFL objects. Changing files automatically results in a new OCFL version being minted.
- [Mirador 4](https://github.com/ProjectMirador/mirador) viewer with selectable text overlay via [mirador-textoverlay](https://github.com/dbmdz/mirador-textoverlay), image tools, and download support
- [PDF.js](https://mozilla.github.io/pdf.js/) inline viewer for PDFs in the `Digital Document` family, with text extraction and searchable excerpts
- Content-model based system that moves files into place and can be used to generate derivatives.
- Uses a [fork of biiif](https://github.com/alxp/biiif) to generate image files, embed hOCR, and support JP2 files.
- [Lunr](https://lunrjs.com)-based search
- Supports both local and remote locations for object files.

![Screenshot of a book in Mirador with metadata and file downloads](/docs/images/demo-book-object.png)

## Digital documents and PDFs

Rows with `field_model: Digital Document` use the generic `DigitalDocument`
content model. It copies the file and metadata and displays the object like the
default model, with a thumbnail, metadata, and file downloads. This covers
XLSX, PPTX, and other digital document formats.

When a Digital Document's `file` is a PDF, Islandty automatically uses the
`PDFDocument` child model instead. It copies the PDF, extracts its text layer
to `<pdf name>.extracted.txt`, links that file in the view's File Downloads
table, and renders the PDF inline with PDF.js.

Non-PDF digital documents do not get the PDF viewer or generated extracted
text. The search index includes only the first `searchExcerptWordLimit` words
of extracted PDF text (default 500). The full text file remains available for
download. Set `searchExcerptWordLimit` in `.env` to change the limit.

## Requirements

- Node.js 22.13 or later (ESM); PDF.js 6 requires 22.13+. Tested on 22.x through 26.x.
- npm 11 or later. One dependency (`mirador-textoverlay`) declares
  `engines.npm >=11.0.0`.
- VIPS (optional: faster native JP2 support; see [docs/jp2.md](docs/jp2.md))

## Installation

Clone the islandty repository and change directory into it.

Then, run

```shell
$ npm install
```

to get all the dependencies.

Optionally, build Sharp against system VIPS for faster native JPEG 2000
support (see [docs/jp2.md](docs/jp2.md)):

```shell
npm run build:sharp
```

Then check that the environment is ready:

```shell
npm run doctor
```

It checks your Node and npm versions, Sharp's JP2/tiling support, whether
`pkg-config` can find libvips for future rebuilds, and whether `.env` points at
files that exist. Each failure prints the command that fixes it. To make
warnings (such as missing JP2 support) exit non-zero, run:

```shell
npm run doctor -- --strict
```

Fix anything it reports before continuing. For JP2/VIPS-specific setup, see
[docs/jp2.md](docs/jp2.md).

### Docker-based installation

If you're having trouble running node.js locally,
see the instructions for running Islandty inside
a docker container at [docs/docker.md](docs/docker.md).

## Quick Start with Islandora Demo Objects

To get up and running with a populated repository, clone the Islandora Demo
Objects next to your Islandty checkout:

```shell
git clone git@github.com:alxp/islandora_demo_objects.git
```

Then copy the sample environment file:

```shell
cp sample.env .env
```

The `dataFileName` and `inputMediaPath` values already point at the demo
objects when both repositories share a parent folder. If you cloned them
somewhere else, edit those two values.

If you have not already completed the [Installation](#installation) steps
(`npm install`, optional `npm run build:sharp`, and `npm run doctor`), do that
now. Then start Islandty:

```shell
npm start
```

This takes less than a minute, and prints the local address it is serving on:

http://localhost:8080

If that port is in use, the port number will increment.

## Setup

These instructions use the [Islandora Demo Objects](https://github.com/Islandora-Devops/islandora_demo_objects) content as a working example (see [Quick Start](#quick-start-with-islandora-demo-objects) to clone it), but can also work with custom data.

### Create a CSV of objects and their metadata

Islandty requires a CSV data file listing your objects. We say that it must be "formatted as though for Islandora Workbench" and in practice this means:
* it must include an `id` or `node_id` column, and that column must be populated for every row,
* it must include a `title` column, and that column must be populated for every row,
* it should include a `file` column, though values in that column are optional,
* it may include additional columns with values. See section below, "Configure your fields".

If you use Islandora Workbench to export objects from Islandora using the `export_csv` or `get_data_from_view` tasks, you can use that CSV as-is as an input data file. See section below, "Configure your fields".

The `id` column is special and should contain distinct values. If a spreadsheet contains duplicates of an `id` value, undefined behaviour will result.

If a CSV from exported Islandora content has 'node_id' rather than 'id', that column will be used as the id.of 'id'

### Create a .env file

You can copy sample.env to .env and change the value of dataFileName to your CSV or Google Sheets share URL.

### Point to your binaries' root folder in `.env`

Your binaries and input data should be in a root folder such that the paths
that point to the files in the metadata CSV
are accurate relative to that root folder. These paths
may be in the `file` column, `thumbnail` column, or whatever
you have configured as file columns in your field configuration.

For the demo objects, clone them next to Islandty as shown in
[Quick Start](#quick-start-with-islandora-demo-objects). Custom data should
also live outside the Islandty tree.

Edit the `.env` file in the islandty project root and set the `inputMediaPath`
to your input data's root folder:

```ini
inputMediaPath=../islandora_demo_objects
```

If using a relative path, it is relative to the Islandty folder.

### Remote media

Islandora Workbench now supports exporting files'URLs rather than downloading them via the ```export_file_url_instead_of_download``` option in the job YAML file.

Islandty will download these files and import them if it finds a URL in a file field column.

### Point to the metadata CSV file in `.env`

Edit the .env file in the islandty project root and set `dataFileName` to
the location of your workbench-esque metadata CSV:

```ini
dataFileName=../islandora_demo_objects/create_islandora_objects.csv
```

The CSV may be within the binaries' root folder, but does not need to be.
If using a relative path, it is relative to the Islandty folder.

### Configure your fields

Islandty comes with field configuration for the Islandora Demo Objects,
but this can be easily configured to display custom metadata fields.

To edit it for your data, edit the file `config/islandtyFieldInfo.json`.
It contains a json array. The key of each item is the raw column name in the CSV.
The value is an array that can contain the following elements:

* `"label"`: a human-readable label for the field. If empty, no label will be displayed.
* `"cardinality"`: either `"1"` or `"-1"` if the field is single or multi-valued, respectively.
* `"type"`: Optional. It may be either
	* `"typed_relation"`: parse the field using Workbench's Typed Relation protocols
 	* `"subject"`: parse the field as though it is a Workbench Taxonomy Term.
	  In your data, a vocabulary may be prepended to the term with a colon
	  (e.g. `field_model:Image`) and Islandty will only display the term (e.g. "Image"). This type option will not work for terms that contain
	  colons. This type option also populates the metadata table with a
	  multi-row header if the field is multi-valued.
  	* `"file"`: Required if intending to use this file in Islandty. By
	  default, it will render a downloadable file link in the metadata table.
	    See also:
	  the `"metadata_display"` option and the `"downloadable"` option.
  	* If empty, fields will be treated as strings.
* `"metadata_display"` Optional, defaults to `true`. If `false` (or if the column is not listed in
this file), then the values will not be displayed in the metadata table.
* `"downloadable"` Optional, defaults to `false`. Render a downloadable file
  link in a "File Downloads" section below the metadata.
The metadata table will be populated in the order that fields appear in this file.

#### Islandora Workbench Field Metadata

If you used the export_csv Islandora Workbench command,
then field data will have been exported at the top of the CSV file.

Islandty uses this data instead if it exists.

This is enabled by setting:

```ini
CSVOverrideFieldInfo=true
```

in your .env file.

### Generate and run the site locally.

Run the site generator with the command `npm start`.

```shell
$ npm start
```

The site will be served at http://localhost:8080/.

## Testing

Run the unit test suite with:

```shell
npm test
```

JP2 tests run with either native Sharp or the WASM fallback. For the optional
native check (`npm run test:jp2`) and JP2 setup, see
[docs/jp2.md](docs/jp2.md).

## MODS Support

Add a `mods` column to the CSV input data file
to have Islandty include MODS data in the
object's metadata section directly. This lets you avoid
having to extract all of those fields
to CSV columns if your source metadata is in MODS format.
Islandty uses an XSLT to extract metadata for display.

## hOCR / Text Overlay support

Islandty uses the [mirador-textoverlay](https://github.com/dbmdz/mirador-textoverlay) plugin for Mirador 4 to display selectable OCR text overlaid on page images.

If Islandty finds a file with extension .hocr
in the same folder as a source image for an
object with content model 'Page' it will
add it to the IIIF manifest generated via biiif.

If you have Tesseract installed locally, you can generate hOCR
for all image files in a folder with the following bash script:

```bash
# Create a set of hOCR files from a directory of JP2s.
for filename in *.jp2 ; do
  extension="${filename##*.}"
  basename="${filename%.$extension}"
  tesseract -c tessedit_create_hocr=1 -c hocr_font_info=0 "$filename" "$basename"
	done
```

## Known Issues/Troubleshooting

### Start here

```shell
npm run doctor
```

It reports every problem it can detect and prints the exact command to fix it.

For Sharp/VIPS/JP2 problems (including `libarchive`, `dzsave`, and missing
native JPEG 2000 support), see [docs/jp2.md](docs/jp2.md).

## Maintainers

- Alexander O'Neill (https://github.com/alxp)
- Rosie Le Faive (https://github.com/rosiel)

## Acknowledgements

The codebase, especially the styling, is originally based on the course
[Learn Eleventy from Scratch](https://learneleventyfromscratch.com) by [Andy Bell](https://piccalil.li).

Extensive credit and gratitude to the Islandora and Islandora Workbench developers for their hard work maintaining the ecosystem
that Islandty has built on and become a part of.

## Copyright and License

Copyright (c) 2024-2025 by Alexander O'Neill and Rosemary Le Faive.

All rights reserved except those permitted by the license and applicable laws.

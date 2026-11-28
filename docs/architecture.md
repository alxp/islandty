## Order of Operations

Islandty's ingest process consists of
several steps that transform the input
spreadsheet and media files into a static web site file structure.

The order of steps is:

1. Read the environment variables and configuration data.
2. Clone the Mirador Textoverlay plugin and compile the Mirador app with Vite.
3. Compile the PDF.js viewer bundle with Vite.
4. Read the input spreadsheet and resolve each row to a content model.
   `Digital Document` rows whose `file` is a PDF resolve to the
   `PDFDocument` child model; other Digital Document formats
   (XLSX, PPTX, etc.) use the generic `DigitalDocument` model.
5. Move files from the media source folder tree into
   the destination folder according to each object's content model.
   `PDFDocument` also extracts the PDF text layer and writes
   `<pdf name>.extracted.txt` next to the PDF. The generic
   `DigitalDocument` model copies files like the default model.
6. Update the object's field data so that media paths
  are relative to the destination web folder
  instead of the source media location.
7. Run Gulp to move images, search assets, the PDF.js worker, and process CSS
   files.
8. Run Eleventy to create HTML files for each object. The resolved model
   selects `partials/PDF-Document.html` or
   `partials/Digital-Document.html` as appropriate.


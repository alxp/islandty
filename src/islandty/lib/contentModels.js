import path from 'node:path';

/**
 * Whether a file path or URL points at a PDF, ignoring query strings and
 * fragments. The extension check is case-insensitive.
 *
 * @param {unknown} file
 * @returns {boolean}
 */
export function isPdfFile(file) {
  if (typeof file !== 'string') return false;
  const clean = file.split(/[?#]/)[0];
  return path.extname(clean).toLowerCase() === '.pdf';
}

/**
 * Derive the content-model class name from a CSV field_model value.
 *
 * @param {unknown} fieldModel
 * @returns {string}
 */
export function getBaseModelName(fieldModel) {
  if (typeof fieldModel !== 'string') return '';
  return fieldModel.split(':').pop().replace(/\s+/g, '');
}

/**
 * Derive the human-readable model name used for layout lookup. Spaces are
 * significant here: `Paged Content` must map to `Paged-Content.html`.
 *
 * @param {unknown} fieldModel
 * @returns {string}
 */
export function getDisplayModelName(fieldModel) {
  if (typeof fieldModel !== 'string') return '';
  return fieldModel.split(':').pop().trim();
}

/**
 * Resolve the Islandty content model and display layout for an item.
 *
 * `Digital Document` is a generic model; PDFs use the PDFDocument child
 * model so PDF extraction and the PDF.js viewer are not applied to XLSX,
 * PPTX, or other digital documents.
 *
 * @param {{ field_model?: unknown, file?: unknown }} item
 * @returns {{ contentModel: string, layoutName: string }}
 */
export function resolveContentModel(item = {}) {
  const base = getBaseModelName(item.field_model);
  const display = getDisplayModelName(item.field_model);

  if (base === 'DigitalDocument') {
    if (isPdfFile(item.file)) {
      return { contentModel: 'PDFDocument', layoutName: 'PDF Document' };
    }
    return { contentModel: 'DigitalDocument', layoutName: 'Digital Document' };
  }

  return { contentModel: base || 'default', layoutName: display };
}

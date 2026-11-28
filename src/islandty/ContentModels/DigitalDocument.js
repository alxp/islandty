import DefaultContentModel from './default.js';

/**
 * Generic Digital Document content model.
 *
 * Digital Documents are not necessarily PDFs (the demo data includes XLSX and
 * PPTX files), so the generic model intentionally mirrors the default ingest
 * and display behaviour for now. PDF-specific extraction and viewing live in
 * the PDFDocument child model.
 *
 * This class is the place to add generic digital-document derivatives or
 * metadata behaviour later.
 */
class DigitalDocumentModel extends DefaultContentModel {}

export default DigitalDocumentModel;

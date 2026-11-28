import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/build/pdf.mjs';
import {
  EventBus,
  PDFLinkService,
  PDFViewer,
} from 'pdfjs-dist/web/pdf_viewer.mjs';

const roots = document.querySelectorAll('[data-pdf-src]');
if (roots.length) {
  GlobalWorkerOptions.workerSrc =
    roots[0].dataset.pdfWorkerSrc || '/js/pdf.worker.min.mjs';
}

const mountViewer = async (root) => {
  const container = root.querySelector('[data-pdf-container]');
  const viewerElement = root.querySelector('[data-pdf-viewer]');
  if (!container || !viewerElement) return;

  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus });
  const viewer = new PDFViewer({
    container,
    viewer: viewerElement,
    eventBus,
    linkService,
  });
  linkService.setViewer(viewer);

  eventBus.on('pagesinit', () => {
    viewer.currentScaleValue = 'page-width';
  });

  try {
    const pdf = await getDocument({ url: root.dataset.pdfSrc }).promise;
    viewer.setDocument(pdf);
    linkService.setDocument(pdf, null);
  } catch (error) {
    console.error('Unable to load PDF:', error);
    const message = document.createElement('p');
    message.className = 'pdf-viewer__error';
    message.textContent =
      'The PDF could not be displayed inline. Use the link below to open it.';
    root.append(message);
  }
};

roots.forEach((root) => {
  mountViewer(root);
});

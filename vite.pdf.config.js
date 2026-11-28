import { defineConfig } from 'vite';
import 'dotenv/config';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    lib: {
      entry: 'src/js/pdf-viewer-entry.js',
      name: 'PdfViewerBundle',
      formats: ['iife'],
      fileName: () => 'pdf-viewer.js',
    },
    outDir: `${process.env.outputDir || 'web'}/js`,
    emptyOutDir: false,
  },
});

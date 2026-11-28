import { dest, src } from 'gulp';
import path from 'path';

const js_dir = path.join(process.env.outputDir || 'web', 'js');
// Grabs the useful javascript,
// and plops them in the dist folder
const lunr = () => {
  return src('./node_modules/lunr/lunr.min.js', {encoding: false})
    .pipe(dest(js_dir));
};

const vue = () => {
  return src('./node_modules/vue/dist/vue.global.prod.js', {encoding: false})
      .pipe(dest(js_dir));
};

const pdfjs = () => {
  return src('./node_modules/pdfjs-dist/build/pdf.worker.min.mjs', {encoding: false})
      .pipe(dest(js_dir));
};

export default [lunr, vue, pdfjs];

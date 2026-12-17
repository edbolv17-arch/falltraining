// Kopiert den PDF.js-Worker nach public/, damit er offline aus dem eigenen Origin geladen wird.
import fs from 'fs';
fs.mkdirSync('public', { recursive: true });
fs.copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'public/pdf.worker.min.mjs');
console.log('pdf.worker.min.mjs → public/');

import { fileURLToPath } from 'node:url';

// En mode worker, PaddleOCR embarque déjà OpenCV et ONNX Runtime dans son worker pré-assemblé :
// leurs copies côté page (10 Mo + 30 Mo) ne servent qu'au mode sans worker, qu'on n'utilise pas.
const vide = fileURLToPath(new URL('./src/vide.js', import.meta.url));

export default {
  base: './', // chemins relatifs : l'app marche aussi dans un sous-dossier (GitHub Pages)
  resolve: {
    alias: [
      { find: /^@techstark\/opencv-js$/, replacement: vide },
      { find: /^onnxruntime-web$/, replacement: vide },
    ],
  },
  // PaddleOCR charge son worker par une URL relative à son propre fichier : on ne le pré-assemble pas.
  optimizeDeps: {
    exclude: ['@paddleocr/paddleocr-js'],
    include: ['@paddleocr/paddleocr-js > clipper-lib', '@paddleocr/paddleocr-js > js-yaml'],
  },
  build: { chunkSizeWarningLimit: 12000 }, // le worker de lecture fait 11 Mo, c'est attendu
};

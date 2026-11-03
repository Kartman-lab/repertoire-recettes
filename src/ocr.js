import { PaddleOCR } from '@paddleocr/paddleocr-js';

// Fichiers servis par l'app (public/) ; URL absolues car le worker résout les chemins depuis son propre script.
const url = (chemin) => new URL(chemin, document.baseURI).href;
let moteur = null;

// Le CNN PP-OCRv6 (détection des lignes + lecture) se télécharge au premier scan puis reste en cache.
function charger() {
  moteur ||= PaddleOCR.create({
    textDetectionModelName: 'PP-OCRv6_small_det',
    textDetectionModelAsset: { url: url('modeles/PP-OCRv6_small_det.tar') },
    textRecognitionModelName: 'PP-OCRv6_small_rec',
    textRecognitionModelAsset: { url: url('modeles/PP-OCRv6_small_rec.tar') },
    worker: true,
    // public/ort/ = onnxruntime-web 1.24.3, la version embarquée dans le worker de paddleocr-js 0.4.2 : à changer avec lui.
    // Un seul fil d'exécution : pas besoin d'en-têtes COOP/COEP chez l'hébergeur.
    ortOptions: { backend: 'wasm', wasmPaths: url('ort/'), numThreads: 1 },
  }).catch((e) => {
    moteur = null;
    throw e;
  });
  return moteur;
}

// Photos -> une liste de lignes { text, poly } par page.
export async function lirePhotos(fichiers, progres) {
  progres('Préparation de la lecture…');
  const ocr = await charger();
  const pages = [];
  for (const [i, f] of fichiers.entries()) {
    progres(fichiers.length > 1 ? `Lecture de la page ${i + 1} sur ${fichiers.length}…` : 'Lecture de la page…');
    const [resultat] = await ocr.predict(await reduire(f));
    pages.push(resultat.items);
  }
  return pages;
}

// Les photos de téléphone (12 Mpx) ralentissent la lecture sans la rendre plus juste.
async function reduire(fichier, max = 2000) {
  const image = await createImageBitmap(fichier);
  const k = Math.min(1, max / Math.max(image.width, image.height));
  if (k === 1) return image;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return createImageBitmap(canvas);
}

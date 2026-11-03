import './style.css';
import { CATEGORIES, SAVEURS, CONTIENT, analyser, deviner, ingredient, etiqueter, traits, ajouter, rechercher, nomsDansPhrase, correspondance } from './lib.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const lignes = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
const CLE = 'recettes';

let dico = {};
let modeleBase = null;
let modeles = null;
let recettes = lire();

function lire() {
  try {
    return JSON.parse(localStorage.getItem(CLE)) || [];
  } catch {
    return [];
  }
}

// Renvoie false si le téléphone a refusé d'enregistrer (plein) : l'appelant garde la saisie.
function ecrire() {
  try {
    localStorage.setItem(CLE, JSON.stringify(recettes));
    return true;
  } catch {
    return false;
  }
}

// Le modèle de base (recettes METRO) + les recettes validées par maman : il apprend de ses corrections.
function apprendre() {
  modeles = structuredClone(modeleBase);
  for (const r of recettes) {
    const t = traits(r, dico);
    if (r.categorie) ajouter(modeles.categorie, t, r.categorie);
    if (r.saveur) ajouter(modeles.saveur, t, r.saveur);
  }
}

// --- Navigation ---
function montrer(vue) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'vue-' + vue;
  for (const b of document.querySelectorAll('.onglets button')) b.dataset.vue === vue ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  $('#titre-vue').textContent = $('#vue-' + vue).dataset.titre;
  if (vue === 'frigo') afficherFrigo();
  window.scrollTo(0, 0);
}
for (const b of document.querySelectorAll('.onglets button')) b.addEventListener('click', () => montrer(b.dataset.vue));
for (const b of document.querySelectorAll('[data-fermer]')) b.addEventListener('click', () => b.closest('dialog').close());

// --- Puces (cases à cocher en forme d'étiquettes) ---
function puces(conteneur, nom, valeurs, type = 'checkbox') {
  conteneur.querySelectorAll('label').forEach((l) => l.remove());
  for (const v of valeurs) {
    conteneur.insertAdjacentHTML('beforeend', `<label class="puce"><input type="${type}" name="${nom}" value="${esc(v)}"><span>${esc(v)}</span></label>`);
  }
}
const coches = (conteneur) => [...conteneur.querySelectorAll('input:checked')].map((i) => i.value);
const cocher = (conteneur, valeurs) => conteneur.querySelectorAll('input').forEach((i) => (i.checked = valeurs.includes(i.value)));

// --- Une recette en une phrase : « Plat salé, avec légumes et féculents. » ---
function resume(r) {
  const cat = r.categorie ? r.categorie[0].toUpperCase() + r.categorie.slice(1) : 'Recette';
  const avec = r.contient.length ? ', avec ' + r.contient.join(', ').replace(/, ([^,]*)$/, ' et $1') : '';
  return `${cat} ${r.saveur || ''}${avec}${r.vegetarien ? ' (végétarien)' : ''}`.replace(/\s+,/g, ',').trim();
}

function carte(r, complement = '') {
  return `<li><button type="button" class="carte" data-id="${esc(r.id)}" data-cat="${esc(r.categorie)}">
    <span class="carte-titre">${esc(r.titre)}</span>
    <span class="carte-resume">${esc(resume(r))}</span>${complement}
  </button></li>`;
}

// --- Mes recettes ---
puces($('#filtres-categorie'), 'categorie', CATEGORIES);
puces($('#filtres-saveur'), 'saveur', SAVEURS);
puces($('#filtres-contient'), 'contient', [...CONTIENT, 'végétarien']);

function afficherListe() {
  const contient = coches($('#filtres-contient'));
  const trouvees = rechercher(recettes, $('#recherche').value, {
    categorie: coches($('#filtres-categorie')),
    saveur: coches($('#filtres-saveur')),
    contient: contient.filter((c) => c !== 'végétarien'),
    vegetarien: contient.includes('végétarien'),
  }).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  for (const el of document.querySelectorAll('#vue-recettes > :not(#compte, #liste)')) el.hidden = !recettes.length;
  $('#liste').innerHTML = trouvees.map((r) => carte(r)).join('');
  $('#compte').innerHTML = !recettes.length
    ? 'Le répertoire est vide. <button type="button" class="lien" id="aller-scanner">Photographie une première recette</button>'
    : trouvees.length
      ? `${trouvees.length} recette${trouvees.length > 1 ? 's' : ''}`
      : 'Aucune recette ne correspond. Enlève un filtre ou un mot.';
  $('#aller-scanner')?.addEventListener('click', () => montrer('scanner'));
}
$('#recherche').addEventListener('input', afficherListe);
for (const id of ['#filtres-categorie', '#filtres-saveur', '#filtres-contient']) $(id).addEventListener('change', afficherListe);
for (const id of ['#liste', '#possibles'])
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('.carte');
    if (b) ouvrirFiche(recettes.find((r) => r.id === b.dataset.id));
  });

// --- Fiche ---
let ouverte = null;
function ouvrirFiche(r) {
  ouverte = r;
  $('#fiche-contenu').dataset.cat = r.categorie;
  $('#fiche-contenu').innerHTML = `
    <header class="bristol-tete">
      <h2 id="fiche-titre">${esc(r.titre)}</h2>
      <p>${esc(resume(r))}</p>
      ${r.infos ? `<p>${esc(r.infos)}</p>` : ''}
    </header>
    <div class="bristol-lignes">
      <h3>Ingrédients</h3>
      <ul>${r.ingredients.map((i) => `<li>${esc(i.texte)}</li>`).join('')}</ul>
      <h3>Préparation</h3>
      <ol>${r.etapes.map((e) => `<li>${esc(e)}</li>`).join('')}</ol>
    </div>`;
  $('#fiche').showModal();
  $('#fiche').scrollTop = 0;
}
$('#modifier').addEventListener('click', () => {
  $('#fiche').close();
  ouvrirEdition(ouverte, 'Modifier la recette');
});
$('#supprimer').addEventListener('click', () => {
  if (!confirm(`Supprimer « ${ouverte.titre} » ? Elle ne pourra pas être récupérée, sauf depuis une copie.`)) return;
  recettes = recettes.filter((r) => r !== ouverte);
  ecrire();
  apprendre();
  $('#fiche').close();
  afficherListe();
});

// --- Édition (après un scan, à la main, ou pour corriger) ---
puces($('#f-categorie'), 'f-categorie', CATEGORIES, 'radio');
puces($('#f-saveur'), 'f-saveur', SAVEURS, 'radio');
puces($('#f-contient'), 'f-contient', [...CONTIENT, 'végétarien']);
let brouillon = null;

function ouvrirEdition(r, titre) {
  brouillon = r;
  const f = $('#formulaire');
  $('#edition-titre').textContent = titre;
  $('#aide-edition').hidden = titre !== 'Vérifie la recette';
  $('#erreur-edition').textContent = '';
  f.titre.value = r.titre;
  f.infos.value = r.infos || '';
  f.ingredients.value = r.ingredients.map((i) => i.texte).join('\n');
  f.etapes.value = r.etapes.join('\n\n');
  cocher($('#f-categorie'), [r.categorie]);
  cocher($('#f-saveur'), [r.saveur]);
  cocher($('#f-contient'), [...r.contient, ...(r.vegetarien ? ['végétarien'] : [])]);
  $('#edition').showModal();
  $('#edition').querySelector('.feuille-corps').scrollTop = 0;
}

// Ingrédients modifiés : on redevine ce qu'il y a dedans, et la catégorie si elle n'est pas choisie.
function redeviner() {
  const f = $('#formulaire');
  const r = { titre: f.titre.value, ingredients: lignes(f.ingredients.value).map((texte) => ({ texte })) };
  const { contient, vegetarien } = etiqueter(r.ingredients, dico);
  cocher($('#f-contient'), [...contient, ...(vegetarien ? ['végétarien'] : [])]);
  const { categorie, saveur } = deviner(r, dico, modeles);
  if (!coches($('#f-categorie')).length) cocher($('#f-categorie'), [categorie]);
  if (!coches($('#f-saveur')).length) cocher($('#f-saveur'), [saveur]);
}
$('#f-ingredients').addEventListener('change', redeviner);

$('#formulaire').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const contient = coches($('#f-contient'));
  const r = {
    id: brouillon.id || crypto.randomUUID(),
    ajoutee: brouillon.ajoutee || new Date().toISOString(),
    titre: f.titre.value.trim(),
    infos: f.infos.value.trim(),
    ingredients: lignes(f.ingredients.value).map((t) => ingredient(t, dico)),
    etapes: f.etapes.value.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean),
    categorie: coches($('#f-categorie'))[0] || '',
    saveur: coches($('#f-saveur'))[0] || '',
    contient: contient.filter((c) => c !== 'végétarien'),
    vegetarien: contient.includes('végétarien'),
  };
  const avant = recettes;
  recettes = brouillon.id ? recettes.map((x) => (x.id === r.id ? r : x)) : [...recettes, r];
  if (!ecrire()) {
    recettes = avant;
    $('#erreur-edition').textContent = 'Le téléphone est plein : la recette n’a pas été enregistrée. Fais une copie des recettes, puis libère de la place.';
    return;
  }
  navigator.storage?.persist?.(); // demande au navigateur de ne jamais effacer les recettes
  apprendre();
  $('#edition').close();
  viderScan();
  afficherListe();
  montrer('recettes');
  ouvrirFiche(r);
});

// --- Scanner ---
let photos = [];
function afficherPhotos() {
  for (const img of $('#pages').querySelectorAll('img')) URL.revokeObjectURL(img.src);
  $('#pages').innerHTML = photos
    .map((p, i) => `<li><img src="${URL.createObjectURL(p)}" alt="Page ${i + 1}"><button type="button" class="bouton discret" data-retirer="${i}">Retirer la page ${i + 1}</button></li>`)
    .join('');
  $('#lire').hidden = !photos.length;
  $('#libelle-photos').textContent = photos.length ? 'Photographier la page suivante' : 'Photographier la recette';
}
function viderScan() {
  photos = [];
  afficherPhotos();
  $('#etat-scan').textContent = '';
}
for (const input of document.querySelectorAll('input.photo'))
  input.addEventListener('change', (e) => {
    photos.push(...e.target.files);
    e.target.value = '';
    $('#etat-scan').textContent = '';
    afficherPhotos();
  });
$('#pages').addEventListener('click', (e) => {
  const i = e.target.dataset.retirer;
  if (i === undefined) return;
  photos.splice(Number(i), 1);
  afficherPhotos();
});
$('#lire').addEventListener('click', async () => {
  const etat = $('#etat-scan');
  $('#lire').disabled = true;
  try {
    const { lirePhotos } = await import('./ocr.js');
    const pages = await lirePhotos(photos, (m) => (etat.textContent = m));
    const r = analyser(pages, dico, modeles);
    if (!r.titre && !r.ingredients.length && !r.etapes.length) {
      etat.textContent = 'Aucun texte trouvé sur la photo. Reprends-la plus près, bien à plat et avec plus de lumière.';
      return;
    }
    etat.textContent = '';
    ouvrirEdition(r, 'Vérifie la recette');
  } catch (err) {
    console.error(err);
    etat.textContent = navigator.onLine
      ? 'La lecture n’a pas marché. Ferme l’application, rouvre-la et réessaie.'
      : 'Il faut internet la première fois, pour télécharger la lecture des photos. Réessaie une fois connectée.';
  } finally {
    $('#lire').disabled = false;
  }
});
$('#ecrire').addEventListener('click', () =>
  ouvrirEdition({ titre: '', infos: '', ingredients: [], etapes: [], categorie: '', saveur: '', contient: [], vegetarien: false }, 'Nouvelle recette'),
);

// --- Qu'est-ce que j'ai ? ---
let dispo = new Set();
function afficherFrigo() {
  const noms = [...new Set(recettes.flatMap((r) => r.ingredients.map((i) => i.nom)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  dispo = new Set([...dispo].filter((n) => noms.includes(n)));
  puces($('#ingredients-dispo'), 'dispo', noms);
  cocher($('#ingredients-dispo'), [...dispo]);
  if (!noms.length) $('#ingredients-dispo').insertAdjacentHTML('beforeend', '<label class="aide">Les ingrédients apparaîtront ici dès qu’une recette sera enregistrée.</label>');
  afficherPossibles();
}
function afficherPossibles() {
  const liste = correspondance(recettes, [...dispo]);
  $('#tout-decocher').hidden = !dispo.size;
  $('#titre-possibles').hidden = !dispo.size;
  $('#possibles').innerHTML = dispo.size && !liste.length
    ? '<li class="aide">Aucune recette avec ces ingrédients pour l’instant.</li>'
    : liste.map((m) => carte(m.recette, `<span class="carte-manque">${m.manque.length ? 'Il te manque : ' + esc(m.manque.join(', ')) : 'Tu as tout ce qu’il faut.'}</span>`)).join('');
}
$('#ingredients-dispo').addEventListener('change', (e) => {
  e.target.checked ? dispo.add(e.target.value) : dispo.delete(e.target.value);
  afficherPossibles();
});
function appliquerPhrase() {
  const noms = [...$('#ingredients-dispo').querySelectorAll('input')].map((i) => i.value);
  const trouves = nomsDansPhrase($('#phrase').value, noms, dico);
  trouves.forEach((n) => dispo.add(n));
  cocher($('#ingredients-dispo'), [...dispo]);
  $('#etat-voix').textContent = $('#phrase').value.trim() && !trouves.length ? 'Aucun de ces ingrédients n’est dans tes recettes.' : '';
  afficherPossibles();
}
$('#phrase').addEventListener('change', appliquerPhrase);
$('#tout-decocher').addEventListener('click', () => {
  dispo.clear();
  $('#phrase').value = '';
  $('#etat-voix').textContent = '';
  afficherFrigo();
});

// Reconnaissance vocale du navigateur quand elle existe ; sinon le micro du clavier marche dans le champ.
const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Reconnaissance) {
  const micro = $('#micro');
  micro.hidden = false;
  micro.addEventListener('click', () => {
    const r = new Reconnaissance();
    r.lang = 'fr-FR';
    r.onresult = (e) => {
      $('#phrase').value = e.results[0][0].transcript;
      appliquerPhrase();
    };
    r.onerror = (e) => ($('#etat-voix').textContent = e.error === 'not-allowed' ? 'Le micro est bloqué : autorise-le dans les réglages du téléphone.' : 'Je n’ai rien entendu. Appuie et parle.');
    r.onend = () => micro.classList.remove('ecoute');
    micro.classList.add('ecoute');
    $('#etat-voix').textContent = 'Je t’écoute…';
    r.start();
  });
}

// --- Sauvegarde ---
$('#ouvrir-reglages').addEventListener('click', () => {
  $('#etat-reglages').textContent = '';
  $('#reglages').showModal();
});
$('#exporter').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(recettes, null, 1)], { type: 'application/json' }));
  a.download = `recettes-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('#etat-reglages').textContent = `Copie de ${recettes.length} recette${recettes.length > 1 ? 's' : ''} créée.`;
});

// Un fichier importé vient d'ailleurs : on ne garde que des recettes bien formées, et on n'écrase rien.
function valide(r) {
  const texte = (v) => (typeof v === 'string' ? v : '');
  if (!r || typeof r !== 'object' || !texte(r.titre).trim() || !Array.isArray(r.ingredients)) return null;
  const ingredients = r.ingredients.map((i) => texte(i?.texte)).filter(Boolean).map((t) => ingredient(t, dico));
  return {
    id: texte(r.id) || crypto.randomUUID(),
    ajoutee: texte(r.ajoutee) || new Date().toISOString(),
    titre: texte(r.titre).trim(),
    infos: texte(r.infos),
    ingredients,
    etapes: Array.isArray(r.etapes) ? r.etapes.map(texte).filter(Boolean) : [],
    categorie: CATEGORIES.includes(r.categorie) ? r.categorie : '',
    saveur: SAVEURS.includes(r.saveur) ? r.saveur : '',
    contient: Array.isArray(r.contient) ? r.contient.filter((c) => CONTIENT.includes(c)) : [],
    vegetarien: r.vegetarien === true,
  };
}
$('#importer').addEventListener('change', async (e) => {
  const fichier = e.target.files[0];
  e.target.value = '';
  if (!fichier) return;
  const etat = $('#etat-reglages');
  let donnees;
  try {
    donnees = JSON.parse(await fichier.text());
  } catch {
    etat.textContent = 'Ce fichier n’est pas une copie de recettes.';
    return;
  }
  const lues = (Array.isArray(donnees) ? donnees : []).map(valide).filter(Boolean);
  const ids = new Set(recettes.map((r) => r.id));
  const nouvelles = lues.filter((r) => !ids.has(r.id));
  const avant = recettes;
  recettes = [...recettes, ...nouvelles];
  if (!ecrire()) {
    recettes = avant;
    etat.textContent = 'Le téléphone est plein : rien n’a été ajouté.';
    return;
  }
  apprendre();
  afficherListe();
  etat.textContent = lues.length
    ? `${nouvelles.length} recette${nouvelles.length > 1 ? 's' : ''} ajoutée${nouvelles.length > 1 ? 's' : ''}, ${lues.length - nouvelles.length} déjà là.`
    : 'Ce fichier ne contient aucune recette.';
});

// --- Démarrage ---
try {
  [dico, modeleBase] = await Promise.all(['donnees/aliments.json', 'donnees/modele.json'].map((f) => fetch(f).then((r) => r.json())));
  apprendre();
  afficherListe();
} catch (err) {
  console.error(err);
  $('#compte').textContent = 'L’application n’a pas fini de se charger. Vérifie la connexion internet puis rouvre-la.';
}

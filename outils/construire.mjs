// Construit public/donnees/aliments.json (Ciqual 2025) et public/donnees/modele.json (recettes METRO).
// Lancer : npm run donnees
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { motsAvecPos, ADJECTIFS, ENTREE, traits, modeleVide, ajouter, classer, ingredient } from '../src/lib.js';

const src = (f) => readFileSync(new URL('./sources/' + f, import.meta.url), 'utf8').replace(/^﻿/, '');
const STOP_FIN = new Set('de d du des la le les l a au aux et en ou un une'.split(' '));

// shortcut: lecture du XML par expressions régulières, fiable seulement pour ce format Ciqual, utiliser un vrai lecteur XML si la source change
const entites = (s) => s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function enregistrements(xml, balise) {
  return [...xml.matchAll(new RegExp(`<${balise}>([\\s\\S]*?)</${balise}>`, 'g'))].map((m) =>
    Object.fromEntries([...m[1].matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map(([, k, v]) => [k, entites(v.trim())])),
  );
}

// --- Ciqual : sous-groupes -> étiquettes de l'app ---
const ssgrp = {}, ssssgrp = {};
for (const g of enregistrements(src('alim_grp.xml'), 'ALIM_GRP')) {
  ssgrp[g.alim_ssgrp_code] = { grp: g.alim_grp_nom_fr, nom: g.alim_ssgrp_nom_fr };
  ssssgrp[g.alim_ssssgrp_code] = g.alim_ssssgrp_nom_fr;
}

function etiquette(sg, sssg) {
  if (/^viandes (crues|cuites)$/.test(sg)) return /poulet|dinde/.test(sssg) ? 'volaille' : 'viande';
  if (/charcuteries/.test(sg)) return /végétales/.test(sssg) ? '' : 'viande';
  if (sg === 'autres produits à base de viande') return 'viande';
  if (/^poissons|produits à base de poissons/.test(sg)) return 'poisson';
  if (/^mollusques et crustacés/.test(sg)) return 'fruits de mer';
  if (sg === 'oeufs') return 'œufs';
  if (sg === 'légumes') return 'légumes';
  if (sg === 'légumineuses') return 'légumineuses';
  if (sg === 'fruits') return 'fruits';
  if (sg === 'pommes de terre et autres tubercules' || sg === 'pâtes, riz et céréales') return 'féculents';
  if (/^fromages/.test(sg)) return /végétales/.test(sssg) ? '' : 'fromage';
  if (/^chocolats/.test(sg)) return 'chocolat';
  return '';
}

// cle -> { formes: {nom affiché: n}, etiq: {"étiquette|groupe": n}, exact }
// Un nom exact (« Pomme, crue ») l'emporte sur les noms qui commencent pareil (« Pomme de terre… »).
const acc = {};
function noter(cle, nom, etiq, groupe, exact) {
  let a = acc[cle];
  if (!a || (exact && !a.exact)) a = acc[cle] = { formes: {}, etiq: {}, exact };
  else if (a.exact && !exact) return;
  a.formes[nom] = (a.formes[nom] || 0) + 1;
  a.etiq[etiq + '|' + groupe] = (a.etiq[etiq + '|' + groupe] || 0) + 1;
}

let nbAliments = 0;
for (const a of enregistrements(src('alim.xml'), 'ALIM')) {
  const g = ssgrp[a.alim_ssgrp_code];
  if (!g || g.grp === 'entrées et plats composés' || g.grp === 'aliments infantiles') continue; // plats tout faits, petits pots
  nbAliments++;
  const base = a.alim_nom_fr.replace(/\([^)]*\)/g, '').split(',')[0].trim().toLowerCase();
  const mots = motsAvecPos(base);
  if (!mots.length) continue;
  const etiq = etiquette(g.nom, ssssgrp[a.alim_ssssgrp_code] || '');
  for (let n = 1; n <= Math.min(4, mots.length); n++) {
    const exact = n === mots.length;
    const dernier = mots[n - 1].mot;
    if (!exact && (STOP_FIN.has(dernier) || (n === 1 && ADJECTIFS.has(dernier)))) continue;
    const cle = mots.slice(0, n).map((m) => m.mot).join(' ');
    noter(cle, base.slice(mots[0].debut, mots[n - 1].fin), etiq, g.nom, exact);
  }
}

// Ingrédients courants absents de Ciqual (vus parmi les ingrédients METRO non reconnus).
const COMPLEMENTS = {
  légumes: ['cèpe', 'girolle', 'morille', 'pleurote', 'chanterelle', 'truffe', 'butternut', 'blette', 'cébette', 'piquillo'],
  'fruits de mer': ['palourde', 'gambas'],
  féculents: ['macaroni', 'linguine', 'tagliatelle', 'gnocchi'],
  fromage: ['chèvre', 'parmigiano'],
  fruits: ['lime'],
  '': ['maïzena', 'fécule', 'cassonade', 'vergeoise', 'glucose', 'muscade', 'badiane', 'bouquet garni', 'citronnelle', 'cognac', 'porto', 'panko', 'tabasco'],
};
for (const [etiq, noms] of Object.entries(COMPLEMENTS))
  for (const nom of noms) noter(motsAvecPos(nom).map((m) => m.mot).join(' '), nom, etiq, 'compléments', true);

const plusFrequent = (o) => Object.entries(o).sort((x, y) => y[1] - x[1])[0][0];
const dico = {};
for (const [cle, a] of Object.entries(acc)) {
  const [etiq, groupe] = plusFrequent(a.etiq).split('|');
  dico[cle] = [plusFrequent(a.formes).replace(/oeu/g, 'œu'), etiq, groupe, a.exact ? 1 : 0];
}

// --- METRO : catégories -> étiquettes d'entraînement ---
const PLATS = ['Viandes', 'Poissons et fruits de mer', 'Plats du jour', "Plats d'hiver", 'Pizzas', 'Burgers'];
// Snacking, cuisines du monde, réceptions… mélangent sucré et salé : écartés pour ne pas apprendre d'erreurs.
function etiquettes(r) {
  const c = r.category.fr;
  const titre = motsAvecPos(r.title).map((m) => m.mot).join(' ');
  if (c === 'Desserts') return { categorie: 'dessert', saveur: 'sucré' };
  if (c === 'Cocktails') return { categorie: 'boisson', saveur: null };
  if (c === 'Sauces') return { categorie: 'sauce', saveur: 'salé' };
  if (c === 'Planches apéritives') return { categorie: 'apéritif', saveur: 'salé' };
  if (PLATS.includes(c)) return { categorie: ENTREE.test(titre) ? 'entrée' : 'plat', saveur: 'salé' };
  return { categorie: null, saveur: null };
}

const exemples = JSON.parse(src('metro.json')).map((r) => {
  const recette = { titre: r.title, ingredients: r.ingredients.map((i) => ingredient(i.raw, dico)) };
  return { id: r.recipe_id, traits: traits(recette, dico), ...etiquettes(r) };
});

function entrainer(liste, champ) {
  const m = modeleVide();
  for (const e of liste) if (e[champ]) ajouter(m, e.traits, e[champ]);
  return m;
}

// Précision sur 1 recette sur 5, jamais vue à l'entraînement.
const test = (e, i) => i % 5 === 0;
for (const champ of ['categorie', 'saveur']) {
  const m = entrainer(exemples.filter((e, i) => !test(e, i)), champ);
  const essais = exemples.filter((e, i) => test(e, i) && e[champ]);
  const bons = essais.filter((e) => classer(m, e.traits).classe === e[champ]).length;
  console.log(`${champ} : ${bons}/${essais.length} justes (${Math.round((100 * bons) / essais.length)} %)`);
}

const nonReconnus = exemples.length && JSON.parse(src('metro.json')).flatMap((r) => r.ingredients).filter((i) => !ingredient(i.raw, dico).nom);
console.log(`Ciqual : ${nbAliments} aliments, ${Object.keys(dico).length} noms. Ingrédients METRO sans aliment reconnu : ${nonReconnus.length}`);

mkdirSync(new URL('../public/donnees/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/donnees/aliments.json', import.meta.url), JSON.stringify(dico));
writeFileSync(new URL('../public/donnees/modele.json', import.meta.url), JSON.stringify({ categorie: entrainer(exemples, 'categorie'), saveur: entrainer(exemples, 'saveur') }));
if (process.argv.includes('--manquants')) console.log(nonReconnus.map((i) => i.raw).slice(0, 80).join('\n'));

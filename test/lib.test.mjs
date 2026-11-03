import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normaliser, corrigerLecture, ingredient, etiqueter, decouperRecette, analyser, modeleVide, ajouter, classer, rechercher, nomsDansPhrase, correspondance } from '../src/lib.js';

const dico = JSON.parse(readFileSync(new URL('../public/donnees/aliments.json', import.meta.url)));
const modeles = JSON.parse(readFileSync(new URL('../public/donnees/modele.json', import.meta.url)));
const nom = (t) => ingredient(t, dico).nom;
const ligne = (text, y, h = 20, x = 10) => ({ text, poly: [[x, y], [x + 300, y], [x + 300, y + h], [x, y + h]] });

test('normaliser : accents, majuscules, pluriels, œ', () => {
  assert.equal(normaliser('Crèmes FRAÎCHES'), 'creme fraiche');
  assert.equal(normaliser("Jaunes d'œufs"), 'jaune d oeuf');
});

test('ingrédients reconnus dans Ciqual', () => {
  assert.equal(nom('20 cl de crème fraîche'), 'crème');
  assert.equal(nom('3 pommes de terre'), 'pomme de terre');
  assert.equal(nom('un petit oignon'), 'oignon');
  assert.equal(nom('6 œufs'), 'œuf');
  assert.equal(nom('quelques cèpes'), 'cèpe');
});

test('étiquettes et végétarien', () => {
  const ings = ['200 g de lardons', '3 pommes de terre', '100 g de gruyère'].map((t) => ({ texte: t }));
  assert.deepEqual(etiqueter(ings, dico), { contient: ['viande', 'féculents', 'fromage'], vegetarien: false });
  assert.equal(etiqueter([{ texte: '2 courgettes' }], dico).vegetarien, true);
  assert.deepEqual(etiqueter([{ texte: '5 pommes' }], dico).contient, ['fruits']); // pas « féculents » comme pomme de terre
});

test('corrections des erreurs de lecture manuscrite', () => {
  assert.equal(corrigerLecture('3 oufs'), '3 œufs');
  assert.equal(corrigerLecture('ajouter les Clufs un par un'), 'ajouter les œufs un par un');
  assert.equal(corrigerLecture('2 æuf'), '2 œuf');
  assert.equal(corrigerLecture('3 0ufs, 2 cufs'), '3 œufs, 2 œufs');
  assert.equal(corrigerLecture('I sachet de levure'), '1 sachet de levure');
  assert.equal(corrigerLecture('Il faut beurrer le moule'), 'Il faut beurrer le moule');
  assert.equal(corrigerLecture('des bœufs'), 'des bœufs');
  assert.equal(normaliser('elngrédients').match(/^\p{L}{0,2}ngredient/u) !== null, true);
});

test('découpage d’une page lue par l’OCR', () => {
  const page = [
    ligne('Gratin dauphinois', 10, 40),
    ligne('Pour 6 personnes', 60),
    ligne('Ingrédients', 90),
    ligne('1 kg de pommes de terre', 120),
    ligne('50 cl de crème', 150),
    ligne('1 gousse d’ail', 180),
    ligne('Préparation', 210),
    ligne('1. Éplucher les pommes de terre et les couper en', 240),
    ligne('rondelles fines.', 270),
    ligne('2. Frotter le plat avec l’ail, verser la crème et en-', 300),
    ligne('fourner 1 h à 160 °C.', 330),
  ];
  assert.deepEqual(decouperRecette([page], dico), {
    titre: 'Gratin dauphinois',
    infos: ['Pour 6 personnes'],
    ingredients: ['1 kg de pommes de terre', '50 cl de crème', '1 gousse d’ail'],
    etapes: ['Éplucher les pommes de terre et les couper en rondelles fines.', 'Frotter le plat avec l’ail, verser la crème et enfourner 1 h à 160 °C.'],
  });
});

test('le modèle METRO classe des recettes de maison', () => {
  const page = (titre, ings) => [[ligne(titre, 0, 40), ...ings.map((t, i) => ligne(t, 60 + 30 * i))]];
  const mousse = analyser(page('Mousse au chocolat', ['200 g de chocolat noir', '6 œufs', '50 g de sucre']), dico, modeles);
  assert.equal(mousse.categorie, 'dessert');
  assert.equal(mousse.saveur, 'sucré');
  const poulet = analyser(page('Poulet basquaise', ['1 poulet', '3 poivrons', '4 tomates', '2 oignons']), dico, modeles);
  assert.equal(poulet.categorie, 'plat');
  assert.equal(poulet.saveur, 'salé');
  assert.deepEqual(poulet.contient, ['volaille', 'légumes']);
  const veloute = analyser(page('Velouté de potiron', ['1 kg de potiron', '1 oignon', '10 cl de crème']), dico, modeles);
  assert.equal(veloute.categorie, 'entrée');
});

test('le modèle apprend des corrections', () => {
  const m = modeleVide();
  ajouter(m, ['t:soupe', 'a:carotte'], 'entrée');
  ajouter(m, ['t:roti', 'a:boeuf'], 'plat');
  assert.equal(classer(m, ['t:soupe']).classe, 'entrée');
  ajouter(m, ['t:soupe', 'a:boeuf'], 'plat');
  ajouter(m, ['t:soupe', 'a:boeuf'], 'plat');
  assert.equal(classer(m, ['t:soupe', 'a:boeuf']).classe, 'plat');
});

const recettes = [
  { titre: 'Tarte aux pommes', categorie: 'dessert', saveur: 'sucré', contient: ['fruits'], vegetarien: true, ingredients: [{ texte: '4 pommes', nom: 'pomme' }, { texte: '1 pâte brisée', nom: 'pâte brisée' }] },
  { titre: 'Quiche lorraine', categorie: 'plat', saveur: 'salé', contient: ['viande', 'œufs'], vegetarien: false, ingredients: [{ texte: '200 g de lardons', nom: 'lardon' }, { texte: '3 œufs', nom: 'œuf' }, { texte: '20 cl de crème fraîche', nom: 'crème fraîche' }, { texte: 'sel, poivre', nom: 'sel' }] },
];

test('recherche par mot et filtres', () => {
  assert.deepEqual(rechercher(recettes, 'creme').map((r) => r.titre), ['Quiche lorraine']);
  assert.deepEqual(rechercher(recettes, 'Pommes').map((r) => r.titre), ['Tarte aux pommes']);
  assert.deepEqual(rechercher(recettes, '', { vegetarien: true }).map((r) => r.titre), ['Tarte aux pommes']);
  assert.deepEqual(rechercher(recettes, '', { contient: ['viande', 'œufs'] }).map((r) => r.titre), ['Quiche lorraine']);
});

test('phrase dite à voix haute -> ingrédients cochés -> recettes', () => {
  const noms = ['pomme', 'pâte brisée', 'lardon', 'œuf', 'crème fraîche', 'sel'];
  const coches = nomsDansPhrase("j'ai des œufs, de la crème et des lardons", noms, dico);
  assert.deepEqual(coches.sort(), ['crème fraîche', 'lardon', 'œuf']);
  const [premiere] = correspondance(recettes, coches);
  assert.equal(premiere.recette.titre, 'Quiche lorraine');
  assert.equal(premiere.score, 1); // le sel compte comme toujours là
  assert.deepEqual(correspondance(recettes, ['pomme'])[0].manque, ['pâte brisée']);
});

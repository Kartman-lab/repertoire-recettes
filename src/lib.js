// Logique sans interface, partagée entre l'app et outils/construire.mjs (mêmes mots des deux côtés).

export const CATEGORIES = ['apéritif', 'entrée', 'plat', 'accompagnement', 'dessert', 'sauce', 'boisson', 'autre'];
export const SAVEURS = ['salé', 'sucré', 'sucré-salé'];
export const CONTIENT = ['viande', 'volaille', 'poisson', 'fruits de mer', 'œufs', 'légumes', 'légumineuses', 'féculents', 'fruits', 'fromage', 'chocolat'];
const CARNES = ['viande', 'volaille', 'poisson', 'fruits de mer'];
const TOUJOURS = ['sel', 'poivre', 'eau', 'huile'];
const STOP = new Set('de d du des la le les l a au aux et en un une pour avec sans sur ou par dan son sa se ce cette'.split(' '));
// Adjectifs qui, seuls, ne désignent pas un aliment (« petit » de « petit pois »).
export const ADJECTIFS = new Set('petit petite grand grande gro grosse demi jeune vert verte blanc blanche noir noire rouge jaune frai fraiche sec seche entier entiere fin fine dou douce nouveau nouvelle vieu extra gra maigre pur cru crue cuit cuite bon bonne beau belle'.split(' '));

// « Crèmes fraîches » -> « creme fraiche » : minuscules, sans accents, au singulier.
export function normaliser(texte) {
  return motsAvecPos(texte).map((m) => m.mot).join(' ');
}

export function motsAvecPos(texte) {
  const sortie = [];
  for (const m of String(texte).matchAll(/[\p{L}\p{N}]+/gu)) {
    let mot = m[0].toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/\p{M}/gu, '');
    if (mot.length > 3 && /[sx]$/.test(mot)) mot = mot.slice(0, -1); // pluriel
    sortie.push({ mot, debut: m.index, fin: m.index + m[0].length });
  }
  return sortie;
}

// Dictionnaire d'aliments : { cle: [nom affiché, étiquette ou "", groupe Ciqual, exact 1/0] }.
// Renvoie chaque aliment trouvé, de gauche à droite, en prenant la suite de mots la plus longue.
export function trouverAliments(texte, dico) {
  const mots = motsAvecPos(texte).map((m) => m.mot);
  const trouves = [];
  for (let i = 0; i < mots.length; ) {
    let pris = 0;
    for (let n = Math.min(4, mots.length - i); n >= 1; n--) {
      const cle = mots.slice(i, i + n).join(' ');
      const e = dico[cle];
      if (e && !(n === 1 && STOP.has(cle))) {
        trouves.push({ cle, nom: e[0], etiquette: e[1] || null, groupe: e[2], exact: e[3] === 1, n, i });
        pris = n;
        break;
      }
    }
    i += pris || 1;
  }
  return trouves;
}

// L'aliment qui nomme une ligne d'ingrédient : le plus long, puis un nom Ciqual exact, puis le premier.
export function alimentPrincipal(texte, dico) {
  const t = trouverAliments(texte, dico);
  t.sort((a, b) => b.n - a.n || b.exact - a.exact || a.i - b.i);
  return t[0] || null;
}

export function ingredient(texte, dico) {
  const a = alimentPrincipal(texte, dico);
  return { texte: texte.trim(), nom: a ? a.nom : null };
}

export function etiqueter(ingredients, dico) {
  const contient = new Set();
  for (const ing of ingredients) for (const a of trouverAliments(ing.texte, dico)) if (a.etiquette) contient.add(a.etiquette);
  const liste = CONTIENT.filter((c) => contient.has(c));
  return { contient: liste, vegetarien: !liste.some((c) => CARNES.includes(c)) };
}

// Ce que regarde le modèle : mots du titre, aliments, groupes Ciqual.
export function traits(recette, dico) {
  const t = new Set();
  for (const m of normaliser(recette.titre || '').split(' ')) if (m.length > 2 && !STOP.has(m)) t.add('t:' + m);
  for (const ing of recette.ingredients || []) {
    for (const a of trouverAliments(ing.texte, dico)) {
      t.add('a:' + a.cle);
      if (a.groupe) t.add('g:' + a.groupe);
    }
  }
  return [...t];
}

// Classifieur bayésien naïf multinomial : de simples comptages, faciles à compléter.
export function modeleVide() {
  return { docs: {}, totaux: {}, comptes: {}, vocab: {} };
}

export function ajouter(modele, traitsListe, classe) {
  modele.docs[classe] = (modele.docs[classe] || 0) + 1;
  const c = (modele.comptes[classe] ||= {});
  for (const t of traitsListe) {
    c[t] = (c[t] || 0) + 1;
    modele.totaux[classe] = (modele.totaux[classe] || 0) + 1;
    modele.vocab[t] = 1;
  }
  return modele;
}

export function classer(modele, traitsListe) {
  const classes = Object.keys(modele.docs);
  if (!classes.length) return null;
  const nDocs = classes.reduce((s, c) => s + modele.docs[c], 0);
  const V = Object.keys(modele.vocab).length + 1;
  const scores = classes.map((c) => {
    let s = Math.log(modele.docs[c] / nDocs);
    const total = modele.totaux[c] || 0;
    for (const t of traitsListe) if (modele.vocab[t]) s += Math.log(((modele.comptes[c][t] || 0) + 1) / (total + V));
    return [c, s];
  });
  scores.sort((a, b) => b[1] - a[1]);
  const max = scores[0][1];
  const somme = scores.reduce((s, [, v]) => s + Math.exp(v - max), 0);
  return { classe: scores[0][0], confiance: 1 / somme };
}

// Erreurs fréquentes de lecture sur l'écriture à la main (mesurées sur des écritures cursives).
export function corrigerLecture(t) {
  return t
    .replace(/(^|[\s(])(?:o|O|0|æ|Æ|ae|ce|Ce|Cl|cl|c|C|a)(ufs?)\b/g, '$1œ$2') // « œufs » lu « oufs », « Clufs »…
    .replace(/^[Il|](?=\s+\p{L})/u, '1'); // « I pot de yaourt » : le 1 manuscrit lu comme un I
}

// Lignes de PaddleOCR ({ text, poly }) d'une ou plusieurs pages -> titre, infos, ingrédients, étapes.
const ENTETE_ING = /^\p{L}{0,2}ngredient/u; // la boucle du I majuscule manuscrit est parfois lue « el »
const ENTETE_ETP = /^(preparation|realisation|etape|deroulement|recette|instruction|methode)\b/;
const INFO = /\b\d+\s*(personne|pers|part|portion)|^(pour|temp|preparation|cuisson|repo)\b.*\d/;
const QUANTITE = /^([\d½¼¾⅓]|un|une|deux|troi|quatre|cinq|six|huit|dix|douze|quelque|pincee|sel|poivre)\b/;
const NUMERO = /^\s*(\d+\s*[.)-]|[-•·*])\s*/;

export function decouperRecette(pages, dico) {
  const r = { titre: '', infos: [], ingredients: [], etapes: [] };
  pages.forEach((lignes, p) => {
    const ls = lignes
      .filter((l) => l.text && l.text.trim())
      .map((l) => {
        const ys = l.poly.map((q) => q[1]);
        return { t: corrigerLecture(l.text.trim()), x: Math.min(...l.poly.map((q) => q[0])), y: Math.min(...ys), h: Math.max(...ys) - Math.min(...ys) };
      })
      // shortcut: lecture de haut en bas, les mises en page sur deux colonnes se mélangent, à régler sur de vraies photos
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (p === 0 && ls.length) {
      const bas = Math.min(...ls.map((l) => l.y)) + (Math.max(...ls.map((l) => l.y + l.h)) - Math.min(...ls.map((l) => l.y))) / 3;
      const titre = ls.filter((l) => l.y <= bas && /\p{L}{2}/u.test(l.t)).sort((a, b) => b.h - a.h)[0];
      if (titre) {
        r.titre = titre.t;
        ls.splice(ls.indexOf(titre), 1);
      }
    }
    let section = null;
    for (const { t } of ls) {
      const n = normaliser(t);
      if (INFO.test(n) && n.split(' ').length <= 8) { r.infos.push(t); continue; }
      if (ENTETE_ING.test(n) && n.split(' ').length <= 4) { section = 'ing'; continue; }
      if (ENTETE_ETP.test(n) && n.split(' ').length <= 4) { section = 'etp'; continue; }
      const long = n.split(' ').length > 10;
      if (section === 'ing' && long) section = 'etp';
      const estIng = section === 'ing' || (section === null && !long && (QUANTITE.test(n) || trouverAliments(t, dico).length > 0));
      if (estIng) {
        // une ligne en minuscule, sans quantité ni aliment (« concassées »), continue l'ingrédient précédent
        if (r.ingredients.length && /^\p{Ll}/u.test(t) && !QUANTITE.test(n) && !trouverAliments(t, dico).length) r.ingredients[r.ingredients.length - 1] += ' ' + t;
        else r.ingredients.push(t);
      } else {
        const prec = r.etapes[r.etapes.length - 1];
        if (prec === undefined || NUMERO.test(t)) r.etapes.push(t.replace(NUMERO, ''));
        else if (/-$/.test(prec)) r.etapes[r.etapes.length - 1] = prec.slice(0, -1) + t;
        else r.etapes[r.etapes.length - 1] = prec + ' ' + t;
      }
    }
  });
  return r;
}

// Les recettes METRO n'ont pas d'étiquette « entrée » : ces mots du titre la donnent (entraînement et devinette).
export const ENTREE = /\b(soupe|veloute|potage|salade|terrine|verrine|gaspacho|carpaccio|rillette|bouillon|tartare de legume)/;

export function deviner(recette, dico, modeles) {
  const tr = traits(recette, dico);
  let categorie = classer(modeles.categorie, tr)?.classe || 'plat';
  if (categorie === 'plat' && ENTREE.test(normaliser(recette.titre || ''))) categorie = 'entrée';
  return { categorie, saveur: classer(modeles.saveur, tr)?.classe || 'salé' };
}

// Photo(s) lue(s) -> brouillon de recette pré-classé, à relire dans le formulaire.
export function analyser(pages, dico, modeles) {
  const d = decouperRecette(pages, dico);
  const recette = { titre: d.titre, infos: d.infos.join(', '), ingredients: d.ingredients.map((t) => ingredient(t, dico)), etapes: d.etapes };
  return Object.assign(recette, etiqueter(recette.ingredients, dico), deviner(recette, dico, modeles));
}

// Recherche : tous les mots tapés doivent se retrouver dans le titre ou les ingrédients, puis filtres.
export function rechercher(recettes, texte, f = {}) {
  const mots = normaliser(texte).split(' ').filter(Boolean);
  return recettes.filter((r) => {
    const foin = ' ' + normaliser([r.titre, ...r.ingredients.map((i) => i.texte)].join(' ')) + ' ';
    if (!mots.every((m) => foin.includes(' ' + m))) return false;
    if (f.categorie?.length && !f.categorie.includes(r.categorie)) return false;
    if (f.saveur?.length && !f.saveur.includes(r.saveur)) return false;
    if (f.contient?.length && !f.contient.every((c) => r.contient.includes(c))) return false;
    if (f.vegetarien && !r.vegetarien) return false;
    return true;
  });
}

// Noms d'ingrédients dits ou écrits -> noms cochés parmi ceux du répertoire.
export function nomsDansPhrase(phrase, nomsConnus, dico) {
  const cles = new Map(nomsConnus.map((n) => [normaliser(n), n]));
  const coches = new Set();
  for (const a of trouverAliments(phrase, dico)) {
    if (cles.has(a.cle)) coches.add(cles.get(a.cle));
    else for (const [c, n] of cles) if (c.startsWith(a.cle + ' ')) coches.add(n); // « crème » -> « crème fraîche »
  }
  return [...coches];
}

const toujoursLa = (nom) => TOUJOURS.some((t) => { const c = normaliser(nom); return c === t || c.startsWith(t + ' '); });

// Recettes classées selon la part de leurs ingrédients disponibles.
export function correspondance(recettes, coches) {
  const ok = new Set(coches);
  return recettes
    .map((r) => {
      const noms = [...new Set(r.ingredients.map((i) => i.nom).filter((n) => n && !toujoursLa(n)))];
      const ont = noms.filter((n) => ok.has(n));
      return { recette: r, score: noms.length ? ont.length / noms.length : 0, ont: ont.length, manque: noms.filter((n) => !ok.has(n)) };
    })
    .filter((m) => m.ont > 0)
    .sort((a, b) => b.score - a.score || a.manque.length - b.manque.length);
}

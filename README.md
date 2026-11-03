# Mes recettes

Une app pour le téléphone de maman. Elle sert à photographier une recette dans un livre, la relire, la ranger, puis la retrouver par titre, par ingrédient ou selon ce qu'il y a dans le frigo.

Tout se passe sur le téléphone : aucune photo n'est envoyée ailleurs, et il n'y a ni compte, ni abonnement, ni coût à l'usage.

## Comment ça marche

1. **Photo** : le bouton *Photographier la recette* ouvre directement l'appareil photo, une page à la fois. *Choisir une photo déjà prise* ouvre la galerie.
2. **Lecture de la photo** : un réseau de neurones déjà entraîné (PaddleOCR PP-OCRv6, un CNN qui repère les lignes de texte puis les lit) tourne dans le navigateur.
3. **Découpage** : des règles simples séparent le titre, les infos (« Pour 4 personnes »), les ingrédients et les étapes (`src/lib.js`, `decouperRecette`).
4. **Classement** :
   - *viande, poisson, légumes, végétarien…* : chaque ingrédient est cherché dans la table d'aliments **Ciqual** de l'Anses ;
   - *entrée, plat, dessert…* et *sucré ou salé* : un **classifieur bayésien naïf**, entraîné sur les 411 recettes **METRO** (data.gouv.fr), complète les règles. Il **réapprend à chaque recette enregistrée par maman**, donc ses corrections améliorent les suivantes.
5. Maman relit et corrige dans le formulaire, puis enregistre. Les recettes restent sur le téléphone (`localStorage`).

## Développer

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

Pour reconstruire le dictionnaire d'aliments et le modèle de classement à partir de `outils/sources/` (Ciqual 2025 en XML, METRO en JSON) :

```bash
npm run donnees
```

Le script affiche la précision mesurée sur une recette METRO sur cinq, mise de côté : 85 % pour la catégorie et 98 % pour sucré/salé.

## Mettre en ligne sur Vercel (gratuit)

Depuis ce dossier, la première fois (Vercel reconnaît Vite : construction `npm run build`, dossier `dist`) :

```bash
vercel
```

Puis, à chaque nouvelle version :

```bash
vercel --prod
```

L'envoi fait environ 55 Mo, grâce à `.vercelignore`, et le site construit 67 Mo, sous la limite de 100 Mo de l'offre gratuite. Vercel fournit le **HTTPS**, obligatoire pour la caméra, le micro et l'installation.

## Installer sur le téléphone de maman

- **iPhone** : ouvrir le lien dans Safari, puis *Partager* → *Sur l'écran d'accueil*. Une fois installée, l'app garde ses recettes même si elle ne sert pas pendant des semaines.
- **Android** : ouvrir le lien dans Chrome, puis menu ⋮ → *Installer l'application*.

Au premier scan, l'app télécharge la lecture des photos : environ 70 Mo, une seule fois, de préférence en Wi-Fi.

## Sauvegarde

Les recettes ne vivent que sur le téléphone. Dans l'app, le bouton en haut à droite → *Faire une copie des recettes* produit un fichier `.json`, à envoyer par mail ou à ranger sur un ordinateur. *Remettre une copie* ajoute les recettes manquantes sans rien écraser.

## Limites connues

- Les **mises en page sur deux colonnes** (ingrédients à gauche, étapes à droite) peuvent se mélanger : on corrige dans le formulaire. À régler sur de vraies photos des livres.
- **Entrée ou plat** est le classement le moins sûr au départ. Il s'appuie sur les mots du titre (soupe, velouté, salade, terrine…) et s'améliore avec les corrections.
- **Écriture à la main** : sur des fiches de test dans cinq écritures (de l'écriture soignée à la cursive), y compris sur une photo floue, de travers et mal éclairée, le modèle fait 1 à 5 % d'erreurs par caractère. Une vraie écriture est plus irrégulière qu'une police : il faut le vérifier sur les fiches de maman. Les erreurs fréquentes (« œufs » lu « oufs », le « 1 » lu « I ») sont corrigées automatiquement (`corrigerLecture`). Si une fiche est illisible, il reste *Écrire une recette à la main* avec le micro du clavier.
- Pas de mode hors ligne complet : il faut une connexion pour ouvrir l'app.

## Sources et licences

- Lecture des photos : [PaddleOCR.js](https://www.npmjs.com/package/@paddleocr/paddleocr-js), modèles PP-OCRv6 (Apache 2.0).
- Aliments : [Table Ciqual 2025](https://doi.org/10.57745/RDMHWY), Anses, Licence Ouverte Etalab 2.0.
- Recettes d'entraînement : [Recettes de chefs METRO France](https://www.data.gouv.fr/datasets/recettes-de-chefs-pour-professionnels), CC-BY 4.0, attribution METRO France.
- Polices : Atkinson Hyperlegible Next (Braille Institute) et Alegreya, via Google Fonts (OFL).

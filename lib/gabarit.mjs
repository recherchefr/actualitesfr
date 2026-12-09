// Gabarit commun des pages générées : en-tête, navigation, pied de page. Le pied de page est aussi injecté dans la
// home par scripts/build.mjs, pour qu'un seul texte fasse foi partout.
import { esc } from './render.mjs';

export const EDITEUR = 'DeepSci Labs LLC';
export const CONTACT = 'contact@actualites.fr';
export const ALERTES_ATOM = 'https://raw.githubusercontent.com/recherchefr/actualitesfr/donnees/public/alertes.xml';

const NAV = [
  ['#wallstreet', 'Wall Street'],
  ['#paris', 'Paris'],
  ['elus/', 'Élus américains'],
  ['milliardaires/', 'Milliardaires'],
  ['lettre/', 'Lettre du matin'],
  ['societes/', 'Sociétés'],
  ['intelligence/', 'Intelligence Pro'],
];

export function navLinks(root) {
  return NAV.map(([href, label]) => `<a href="${root}${href}">${esc(label)}</a>`).join('');
}

const col = (title, links) => `<div class="pied-col"><h2>${esc(title)}</h2><ul>${links
  .map(([href, label, attrs = '']) => `<li><a href="${esc(href)}"${attrs}>${esc(label)}</a></li>`).join('')}</ul></div>`;

// Pied de page : rubriques, données et méthode, informations légales, avertissements. `root` : chemin relatif
// vers la racine du site ('' pour la home, '../' ou '../../' pour les pages).
export function footer(root = '') {
  return `<footer class="pied">
<div class="wrap">
<div class="pied-grille">
<div class="pied-marque">
<a class="logo" href="${root || './'}">Actualites<span>.fr</span></a>
<p>Actualités financières : qui achète, qui vend. Chaque jour, les achats et ventes d’actions déclarés par les dirigeants, les élus américains et les grandes fortunes, reliés au document officiel qui fait foi.</p>
<p><a class="pied-cta" href="${root}contact/">Nous écrire</a></p>
</div>
${col('Rubriques', [
    [root + '#wallstreet', 'Wall Street'], [root + '#paris', 'Bourse de Paris'], [root + 'elus/', 'Élus américains'],
    [root + 'milliardaires/', 'Milliardaires'], [root + 'lettre/', 'Lettre du matin'], [root + 'societes/', 'Sociétés'],
    [root + 'dirigeants/', 'Dirigeants'], [root + 'radar/', 'Radar'],
  ])}
${col('Données et méthode', [
    [root + 'methode/', 'Méthode de lecture'], [root + 'sources/', 'Sources et licences'], [root + 'corrections/', 'Corrections'],
    [ALERTES_ATOM, 'Flux des alertes (Atom)', ' rel="nofollow"'], [root + 'radar/', 'État de la collecte'],
  ])}
${col('Le site', [
    [root + 'a-propos/', 'À propos'], [root + 'intelligence/', 'Intelligence Pro'], [root + 'mentions-legales/', 'Mentions légales'],
    [root + 'cgu/', 'Conditions d’utilisation'], [root + 'confidentialite/', 'Confidentialité'], [root + 'contact/', 'Contact'],
  ])}
</div>
<div class="pied-bas">
<p>Informations tirées de déclarations réglementaires publiques (SEC, AMF, Congrès des États-Unis), reprises telles que déclarées, chacune reliée à son document. Elles ne constituent ni un conseil en investissement ni une recommandation. Aucun cours de bourse n’est affiché. Heures exprimées à Paris, sauf mention contraire.</p>
<p>Fortunes : estimations de Forbes (World’s Billionaires 2026, données au 1er mars 2026). Données des élus américains reprises pour l’information du public uniquement (5 U.S.C. § 13107(c)).</p>
<p>© 2026 ${EDITEUR}, éditeur d’Actualites.fr. Ce site ne dépose aucun cookie et ne mesure pas l’audience.</p>
</div>
</div>
</footer>`;
}

export function layout({ root, title, description, canonicalPath, body, kicker = 'Actualités financières : qui achète, qui vend' }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonicalPath ? `<meta property="og:title" content="${esc(title)}">\n` : ''}<link rel="stylesheet" href="${root}assets/pages.css">
</head>
<body>
<header class="pg-head"><div class="wrap">
  <a class="logo" href="${root || './'}">Actualites<span>.fr</span></a>
  <span class="tag">${esc(kicker)}</span>
  <nav aria-label="Rubriques">${navLinks(root)}</nav>
</div></header>
<main class="wrap">
${body}
</main>
${footer(root)}
</body>
</html>
`;
}

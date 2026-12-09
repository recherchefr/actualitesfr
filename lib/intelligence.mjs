// Page « Intelligence Pro » : ce que le service fait aujourd'hui, ce qui est en préparation (jamais vendu avant
// d'exister), pour qui, avec quelle couverture (relevée sur l'état de collecte au moment du build) et quels
// garde-fous. Reprend l'esprit de la page /intelligence/ de l'ancien site (statut honnête par fonction,
// transparence de la couverture) pour le produit « qui achète, qui vend ».
import { esc } from './render.mjs';
import { layout } from './gabarit.mjs';

const intFR = new Intl.NumberFormat('fr-FR');
const SOURCES = [
  ['sec', 'SEC (formulaires 4 des dirigeants américains)'],
  ['amf', 'AMF (déclarations des dirigeants en France)'],
  ['house', 'Chambre des représentants (élus américains)'],
  ['senate', 'Sénat (élus américains)'],
];
const STATUTS = { ok: 'à jour', partiel: 'partielle', erreur: 'en erreur', pause: 'en pause', desactive: 'désactivée', inactif: 'sans appel' };

const heureParis = iso => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'jamais');

export const FONCTIONS = [
  ['disponible', 'Lecture horaire des formulaires 4 de la SEC', 'Achats et ventes des dirigeants américains, requalification des achats automatiques, ventes pour l’impôt et plans 10b5-1 signalés.'],
  ['disponible', 'Lecture des déclarations des dirigeants publiées par l’AMF', 'Remises d’actions, allers-retours et déclarations tardives signalés ; proches des dirigeants jamais nommés.'],
  ['disponible', 'Élus américains : Chambre et Sénat', 'Opérations des membres du Congrès, fourchettes légales, déclarations hors délai. Information du public, hors offre payante.'],
  ['disponible', 'Milliardaires et leurs groupes', 'Déclarations rattachées par identifiant officiel ; ventes et achats des dirigeants de 31 groupes cotés.'],
  ['disponible', 'Pages société et dirigeant, lettre du matin sur le site', 'Historique lu, totaux sur 90 jours, documents officiels en lien.'],
  ['preparation', 'Alertes sur vos listes', 'Clients, prospects, indices : prévenu dès la déclaration publiée. Aucune alerte n’est envoyée aujourd’hui.'],
  ['preparation', 'Lettre du matin par e-mail', 'La lettre est publiée sur le site ; l’envoi par e-mail n’est pas encore ouvert.'],
  ['preparation', 'Intentions de vente (formulaire 144)', 'Le signal de liquidité avant la vente elle-même.'],
  ['preparation', 'Export CSV et historique complet', 'Pour vos outils et vos dossiers clients.'],
  ['prevu', 'Belgique (FSMA)', 'Déclarations des dirigeants des sociétés cotées à Bruxelles.'],
];
const BADGES = { disponible: 'Disponible', preparation: 'En préparation', prevu: 'Prévu' };

export function intelligencePage({ couverture = {}, status = null, root = '../' } = {}) {
  const c = couverture;
  const sources = SOURCES.map(([id, label]) => {
    const s = status?.sources?.[id];
    return `<tr><td data-l="Source">${esc(label)}</td><td data-l="État">${s ? `<span class="etat etat-${esc(s.status || 'inactif')}">${esc(STATUTS[s.status] || s.status || 'n.d.')}</span>` : '<span class="muted">pas encore lue</span>'}</td><td data-l="Dernier succès">${esc(heureParis(s?.lastSuccess))}</td></tr>`;
  }).join('');
  const chiffres = [
    [c.societes, 'sociétés avec au moins une déclaration lue'],
    [c.declarants, 'déclarants (dirigeants, administrateurs, actionnaires)'],
    [c.documentsSec, 'formulaires SEC lus sur les 30 derniers jours'],
    [c.documentsAmf, 'déclarations AMF lues sur les 30 derniers jours'],
    [c.rapportsElus, 'rapports d’élus lus (Chambre et Sénat)'],
    [c.fortunes, 'grandes fortunes reliées à un déclarant officiel'],
  ].filter(([n]) => typeof n === 'number');
  const fonctions = FONCTIONS.map(([etat, titre, texte]) => `<li class="fn fn-${etat}"><span class="badge b-${etat}">${BADGES[etat]}</span><div><b>${esc(titre)}</b><p>${esc(texte)}</p></div></li>`).join('');
  const body = `
<h1>Le jour où votre client vend, vous devez déjà le savoir</h1>
<p class="lead">Intelligence Pro réunit ce que les régulateurs publient sur les dirigeants, les élus américains et les grandes fortunes : lu chaque heure, vérifié, relié au document officiel, et classé par signal de liquidité.</p>
<p class="cta-ligne"><a class="bouton" href="${root}contact/?objet=pro">Demander une démonstration sur vos listes</a> <a href="#fonctions">Ce qui fonctionne aujourd’hui</a></p>

<h2 class="h2">Pour qui</h2>
<div class="cas">
<div><h3>Banque privée et gestion de patrimoine</h3><p>Un dirigeant cède une ligne : c’est un événement de liquidité. Être le premier à le savoir, c’est être le premier à appeler.</p></div>
<div><h3>Family offices</h3><p>Ventes groupées, dirigeants qui allègent, fondateurs qui donnent : les flux de vos sociétés, lus et classés chaque matin.</p></div>
<div><h3>Presse et analyse</h3><p>Chronologie sourcée d’un dirigeant, d’une société ou d’un élu, avec le document officiel à chaque ligne.</p></div>
</div>

<h2 class="h2" id="fonctions">Ce qui fonctionne aujourd’hui, ce qui arrive</h2>
<p class="muted small">Une fonction en préparation n’est pas vendue. Aucune alerte n’est envoyée aujourd’hui.</p>
<ul class="fonctions">${fonctions}</ul>

<h2 class="h2">Couverture, telle qu’elle est</h2>
${chiffres.length ? `<div class="kpis kpis-6">${chiffres.map(([n, l]) => `<div><b>${intFR.format(n)}</b><span>${esc(l)}</span></div>`).join('')}</div>` : ''}
<div class="tbl"><table><thead><tr><th>Source officielle</th><th>État au dernier passage</th><th>Dernier succès (Paris)</th></tr></thead><tbody>${sources}</tbody></table></div>
<p class="muted small">Relevé ${c.releve ? 'du ' + esc(heureParis(c.releve)) + ' (heure de Paris)' : 'au dernier passage'}. État détaillé de chaque source : <a href="${root}radar/">état de la collecte</a>. Limites connues : marché américain lu dans la limite de 300 formulaires par passage ; rapports d’élus déposés sur papier non transcrits ; Belgique pas encore couverte.</p>

<h2 class="h2">Garde-fous</h2>
<ul class="garde">
<li><b>Aucune donnée inventée.</b> Chaque chiffre vient d’un document officiel daté, en lien sur la ligne.</li>
<li><b>Lecture prudente.</b> Une remise d’actions gratuites n’est pas un achat ; une vente pour régler l’impôt est signalée comme telle. <a href="${root}methode/">Méthode de lecture</a>.</li>
<li><b>Corrections publiques.</b> Une erreur de lecture est corrigée et datée. <a href="${root}corrections/">Corrections</a>.</li>
<li><b>Vie privée.</b> Fonction et déclarations publiques seulement : ni adresse, ni coordonnées, ni proches nommés.</li>
<li><b>Élus américains hors offre payante.</b> La loi américaine (5 U.S.C. § 13107(c)) réserve ces données à l’information du public.</li>
<li><b>Ni conseil, ni promesse.</b> Aucune recommandation d’achat ou de vente, aucun cours affiché. <a href="${root}sources/">Sources et licences</a>.</li>
</ul>

<h2 class="h2">Offres</h2>
<div class="offres">
<div><h3>Lecteur</h3><p class="prix">Gratuit</p><p>Le site, la lettre du matin en ligne, les pages société, dirigeant, élus et milliardaires.</p><p class="badge b-disponible">Disponible</p></div>
<div class="principale"><h3>Pro</h3><p class="prix">149 € HT <span>par mois</span></p><p>Alertes sur vos listes, signaux de liquidité filtrés, export et historique complet.</p><p class="badge b-preparation">En préparation, pas encore commercialisée</p></div>
<div><h3>Cabinet</h3><p class="prix">Sur devis</p><p>Plusieurs utilisateurs, couverture sur mesure, études dédiées.</p><p><a href="${root}contact/?objet=pro">En parler</a></p></div>
</div>
<div class="cta-box"><strong>Voir ce que la veille aurait signalé pour vos clients</strong> Indiquez les sociétés ou les dirigeants qui comptent pour vous. <a href="${root}contact/?objet=pro">Demander une démonstration</a></div>`;
  return layout({ root, title: 'Intelligence Pro : signaux de liquidité des dirigeants · Actualites.fr', description: 'Cessions et achats déclarés par les dirigeants, les élus américains et les grandes fortunes, lus chaque heure et reliés au document officiel : ce qui fonctionne, ce qui arrive, la couverture réelle.', canonicalPath: 'intelligence/', body, kicker: 'Actualités financières : Intelligence Pro' });
}

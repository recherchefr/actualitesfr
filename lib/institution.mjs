// Pages institutionnelles : à propos, méthode, sources, corrections, mentions légales, conditions d'utilisation,
// confidentialité. Textes repris des pages légales de l'ancien site (dépôt verityWt/actualites-milliards,
// data/legal.json, 24 novembre 2026) et adaptés au nouveau site : pas de formulaire, pas de cookie, pas de mesure
// d'audience, polices hébergées sur le site, données lues depuis la branche publique « donnees » sur GitHub.
import { esc } from './render.mjs';
import { CONTACT, EDITEUR, layout } from './gabarit.mjs';

export const MAJ = '9 décembre 2026';
const mail = `<a href="mailto:${CONTACT}">${CONTACT}</a>`;
const form = (objet, texte = 'le formulaire de contact') => `<a href="../contact/${objet ? '?objet=' + objet : ''}">${texte}</a>`;

const page = (slug, title, description, html, kicker) => [`${slug}/index.html`, layout({
  root: '../', title: `${title} · Actualites.fr`, description, canonicalPath: slug + '/', kicker,
  body: `<h1>${esc(title)}</h1>\n<p class="muted small">Mise à jour : ${MAJ}</p>\n<div class="prose">${html}</div>`,
})];

function sourcesHTML(sources) {
  const statut = { active: 'active', active_if_identified: 'active (identification SEC fournie)', disabled: 'désactivée' };
  return sources.map(s => `<section class="src-item"><h2 class="h3">${esc(s.name)}</h2>
<p><strong>Statut :</strong> ${esc(statut[s.status] || s.status)}. <strong>Coût :</strong> ${esc(s.cost || 'n.d.')}</p>
<p><strong>Usage :</strong> ${esc(s.use)}</p>
<p><strong>Conditions :</strong> ${esc(s.license)}${s.termsUrl ? ` <a href="${esc(s.termsUrl)}" rel="nofollow noopener">Conditions de la source</a>` : ''}</p>
<p class="muted small"><strong>Limites :</strong> ${esc(s.limits)}</p></section>`).join('\n');
}

export function institutionPages({ sources = [], checkedOn = null } = {}) {
  const pages = [
    page('a-propos', 'À propos', 'Ce que publie Actualites.fr, pour qui, et ce que nous ne faisons pas.', `
<p>Actualites.fr est un site d’actualités financières centré sur une question : <strong>qui achète, qui vend</strong>. Chaque jour, nous lisons les déclarations officielles des dirigeants de sociétés cotées à Wall Street et à Paris, des membres du Congrès des États-Unis (Chambre des représentants et Sénat) et des grandes fortunes, et nous les publions reliées au document qui fait foi.</p>
<h2>Pour qui</h2>
<p>Banquiers privés, conseillers en gestion de patrimoine et family offices, qui ont besoin de savoir quand un dirigeant encaisse ; investisseurs particuliers et journalistes, qui veulent lire ces déclarations sans passer par les bases en anglais.</p>
<h2>Ce que nous faisons</h2>
<ul>
<li>Nous lisons chaque déclaration jusqu’au bout : une « acquisition » qui est en réalité une remise d’actions gratuites n’est pas présentée comme un achat ; une vente faite pour régler l’impôt est signalée comme telle.</li>
<li>Chaque ligne publiée renvoie à son document officiel (SEC, AMF, Clerk of the House).</li>
<li>Les montants sont repris tels que déclarés, avec leur devise. Aucun chiffre n’est estimé par nous.</li>
</ul>
<h2>Ce que nous ne faisons pas</h2>
<ul>
<li>Aucun conseil en investissement, aucune recommandation d’achat ou de vente, aucune promesse de performance.</li>
<li>Aucun cours de bourse, aucune rumeur, aucune information sur la vie privée des personnes citées.</li>
<li>Aucun texte de fait rédigé par une IA : les faits viennent des déclarations, la mise en forme est automatique et vérifiable.</li>
</ul>
<h2>Éditeur et contact</h2>
<p>Actualites.fr est édité par ${EDITEUR}. Voir les <a href="../mentions-legales/">mentions légales</a>. Pour nous écrire : ${form('')}.</p>`),

    page('methode', 'Méthode de lecture', 'Comment nous lisons les déclarations des dirigeants, des élus américains et des grandes fortunes.', `
<h2>Fréquence</h2>
<p>La collecte tourne chaque heure, à la 17e minute. La lettre du matin est arrêtée chaque jour ouvré à 6 h (heure de Paris), à partir des déclarations publiées la veille ; si la SEC ou l’AMF n’a pas répondu, elle attend jusqu’à 10 h puis paraît avec un avertissement. Les horaires des marchés suivent les calendriers officiels de la NYSE et d’Euronext.</p>
<h2>Wall Street : formulaires 4 de la SEC</h2>
<ul>
<li>Seuls les codes P (achat) et S (vente) sont des achats et des ventes. Attributions, exercices d’options, donations et conversions sont publiés à part, sous leur nom.</li>
<li>Les achats automatiques (plan d’actionnariat salarié, réinvestissement de dividendes, plan retraite) sont requalifiés : ils ne traduisent aucune décision d’achat.</li>
<li>Une vente déclarée pour régler l’impôt dû à la remise d’actions (« sell-to-cover ») est signalée. Un plan de cession programmée (règle 10b5-1) est signalé quand le formulaire ou ses notes l’indiquent.</li>
<li>Plusieurs ordres d’un même dépôt sont regroupés, avec un prix moyen pondéré et la fourchette des prix.</li>
<li>La couverture de l’ensemble du marché américain est plafonnée à 300 formulaires par passage : un dépôt peut apparaître avec quelques heures de retard. Les sociétés du portefeuille suivi sont lues en priorité.</li>
</ul>
<h2>Paris : déclarations publiées par l’AMF</h2>
<ul>
<li>Nature, prix, volume, dates d’opération et de réception repris de la déclaration (base BDIF).</li>
<li>Remises d’actions gratuites ou de performance, allers-retours du même jour et opérations hors marché sont écartés des achats et des ventes, ou signalés.</li>
<li>Une déclaration reçue plus de 3 jours ouvrés après l’opération est signalée.</li>
<li>Une personne physique liée à un dirigeant n’est pas nommée : seul son rattachement au dirigeant est indiqué. Deux déclarants homonymes de deux sociétés différentes ne sont jamais fusionnés.</li>
</ul>
<h2>Élus américains : rapports de la Chambre des représentants et du Sénat</h2>
<ul>
<li>Rapports de transactions périodiques (STOCK Act) publiés par le Clerk of the House (lus dans leur PDF) et par le Secrétariat du Sénat (site eFD, consulté après acceptation de ses conditions d’utilisation). Montants par fourchette, comme la loi l’exige.</li>
<li>Une opération déclarée plus de 45 jours après sa date est signalée. Les rapports déposés sur papier (images) ne sont pas transcrits automatiquement : ils sont listés avec leur lien.</li>
<li>Pour le Sénat, la liste officielle ne donne pas l’État du sénateur : seul « Sénat » est indiqué.</li>
</ul>
<h2>Milliardaires</h2>
<ul>
<li>Fortunes : estimations de Forbes (World’s Billionaires 2026, données au 1er mars 2026), citées comme telles.</li>
<li>Une déclaration est rattachée à une fortune par l’identifiant officiel du déclarant à la SEC (CIK), relevé sur la page de la société qui liste ses déclarants. En France, faute d’identifiant, seulement pour une fortune familiale : nom de famille du déclarant et groupe de la famille.</li>
</ul>
<h2>Erreurs</h2>
<p>Un document officiel peut contenir une erreur du déclarant (date impossible, montant incohérent) : nous la signalons sans la corriger nous-mêmes. Une erreur de notre lecture se signale par ${form('correction')} ; voir la page <a href="../corrections/">Corrections</a>.</p>`),

    page('sources', 'Sources et licences', 'Les sources officielles lues par Actualites.fr, leurs conditions de réutilisation et leurs limites.', `
<p>Chaque source est déclarée dans le fichier public <code>config/sources.json</code> du projet${checkedOn ? `, vérifié le ${esc(checkedOn)}` : ''}. Aucune donnée ne provient d’une source absente de cette liste.</p>
${sourcesHTML(sources)}
<section class="src-item"><h2 class="h3">Forbes, World’s Billionaires 2026</h2>
<p><strong>Usage :</strong> rang, fortune estimée, pays et secteur des 200 premières fortunes, données au 1er mars 2026, cités comme estimations de Forbes.</p>
<p class="muted small"><strong>Limites :</strong> estimations publiées par un tiers à une date donnée, pas des données comptables ; non mises à jour en continu.</p></section>`),

    page('corrections', 'Corrections', 'Comment signaler une erreur et comment nous corrigeons.', `
<p>Chaque ligne publiée renvoie au document officiel qui fait foi. Si notre lecture s’en écarte, signalez-le par ${form('correction')} en indiquant la page et la ligne concernées.</p>
<h2>Notre engagement</h2>
<ul>
<li>Chaque signalement est vérifié contre le document officiel.</li>
<li>Une erreur de notre lecture est corrigée, et la correction est datée sur la page concernée et listée ici.</li>
<li>Une erreur du déclarant dans le document officiel est signalée, jamais corrigée par nous.</li>
<li>Toute personne citée peut exercer son droit de réponse par ${form('reponse', 'le même formulaire')}.</li>
</ul>
<h2>Corrections publiées</h2>
<p>Aucune correction publiée à ce jour.</p>`),

    page('mentions-legales', 'Mentions légales', 'Éditeur, directeur de la publication, hébergeur et contact du site Actualites.fr.', `
<h2>Éditeur</h2>
<p>Le site Actualites.fr est édité par <strong>${EDITEUR}</strong>, société à responsabilité limitée de droit de l’État du Wyoming (États-Unis), enregistrée auprès du Wyoming Secretary of State sous le numéro 2025-001763387.</p>
<p>Siège : 5830 E 2nd St, Suite 7000, Casper, WY 82609, États-Unis.</p>
<p>Adresse électronique : ${mail}. Pour toute demande, le ${form('', 'formulaire de contact')} oriente votre message selon son objet.</p>
<h2>Directeur de la publication</h2>
<p>Pierre Thoney, en qualité de représentant légal de ${EDITEUR}.</p>
<h2>Hébergement</h2>
<p>Pendant la phase de prévisualisation, le site est hébergé par GitHub, Inc. (service GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis. Les fichiers de données qu’il affiche sont servis par GitHub depuis le dépôt public du projet.</p>
<p>À sa mise en ligne sur le domaine actualites.fr, il sera hébergé par Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis, téléphone +1 888 993 5273.</p>
<h2>Nature du service</h2>
<p>Actualites.fr publie des informations tirées de déclarations réglementaires publiques. Il ne fournit aucun conseil en investissement, aucune recommandation personnalisée et aucun service d’investissement.</p>
<h2>Personnes citées</h2>
<p>Seules la fonction et les opérations déclarées publiquement figurent sur le site : ni adresse, ni coordonnées, ni déplacement, ni vie privée. Toute personne citée peut demander la rectification d’une information inexacte ou exercer son droit de réponse par ${form('reponse')}, en indiquant la page concernée.</p>
<h2>Propriété intellectuelle</h2>
<p>La structure du site, ses textes et sa mise en forme appartiennent à ${EDITEUR}. Les documents officiels cités restent ceux de leurs émetteurs. Les marques et noms d’entreprises appartiennent à leurs titulaires ; leur mention n’implique aucun partenariat. Les estimations de fortune sont celles de Forbes, citées comme telles.</p>`),

    page('cgu', 'Conditions générales d’utilisation', 'Conditions d’utilisation du site Actualites.fr.', `
<h2>1. Objet</h2>
<p>Les présentes conditions encadrent l’utilisation du site Actualites.fr, édité par ${EDITEUR} (voir les <a href="../mentions-legales/">mentions légales</a>). En naviguant sur le site, vous les acceptez.</p>
<h2>2. Accès</h2>
<p>Le site est accessible gratuitement, sans inscription. L’éditeur peut suspendre, modifier ou interrompre tout ou partie du site, notamment pour maintenance, sans indemnité. L’offre Pro présentée sur le site n’est pas encore commercialisée ; elle fera l’objet de conditions particulières.</p>
<h2>3. Nature des informations</h2>
<p>Les opérations publiées sont reprises de déclarations réglementaires (SEC, AMF, Chambre des représentants et Sénat des États-Unis) telles que déclarées, avec un lien vers chaque document. Elles peuvent être publiées avec retard, être incomplètes ou contenir des erreurs du déclarant. Les fortunes affichées sont des estimations de Forbes à la date indiquée. Ces informations sont fournies à titre d’information générale et ne constituent ni un conseil en investissement, ni une recommandation, ni une sollicitation d’achat ou de vente.</p>
<h2>4. Données des élus américains</h2>
<p>Les rapports des membres du Congrès sont repris pour l’information du public. La loi américaine (5 U.S.C. § 13107(c)) interdit de les obtenir ou de les utiliser à des fins commerciales autres que l’information du public par les médias, pour établir la solvabilité d’une personne ou pour solliciter des fonds. Cette interdiction s’applique aussi à leurs lecteurs.</p>
<h2>5. Utilisation interdite</h2>
<p>Il est interdit d’utiliser le site ou ses contenus pour harceler, suivre, localiser ou contacter de manière intrusive une personne citée, ou de reproduire le site en tout ou partie à des fins commerciales sans autorisation écrite.</p>
<h2>6. Liens externes</h2>
<p>Les liens vers les documents officiels et les sources sont fournis pour vérification. L’éditeur n’est pas responsable du contenu de ces sites.</p>
<h2>7. Responsabilité</h2>
<p>L’éditeur s’efforce de publier des informations exactes et sourcées, sans pouvoir garantir l’absence d’erreur. Le document officiel fait foi. Signalez toute erreur par ${form('correction')} : elle sera vérifiée et corrigée si elle est fondée.</p>
<h2>8. Données personnelles</h2>
<p>Voir la page <a href="../confidentialite/">Confidentialité</a>.</p>
<h2>9. Modification</h2>
<p>Ces conditions peuvent être modifiées ; la date de mise à jour figure en haut de la page.</p>
<h2>10. Droit applicable</h2>
<p>Les présentes conditions sont soumises au droit français pour les utilisateurs résidant en France, sans préjudice des dispositions impératives protégeant les consommateurs dans leur pays de résidence.</p>`),

    page('confidentialite', 'Politique de confidentialité', 'Données personnelles sur Actualites.fr : ce qui est collecté, pourquoi, et vos droits.', `
<h2>Responsable du traitement</h2>
<p>${EDITEUR}, 5830 E 2nd St, Suite 7000, Casper, WY 82609, États-Unis. Contact : ${form('donnees')} (objet « Données personnelles »).</p>
<h2>Ce que nous ne collectons pas</h2>
<p>Le site ne demande aucune inscription, ne dépose aucun cookie, n’utilise aucun outil de mesure d’audience, aucun traceur publicitaire ni aucun bouton de réseau social. Les polices de caractères sont hébergées sur le site lui-même.</p>
<h2>Formulaire de contact</h2>
<p>Le formulaire recueille l’objet de votre demande, vos nom et adresse électronique et, si vous les indiquez, votre société, votre fonction, votre téléphone, la page concernée et votre message. Ces données servent uniquement à traiter votre demande (base légale : votre consentement, donné en cochant la case du formulaire) ; elles ne sont ni publiées ni cédées. Elles sont conservées dans une base de données hébergée par Cloudflare, Inc. et supprimées automatiquement au plus tard 12 mois après réception. Pour limiter les abus, une empreinte quotidienne chiffrée de votre adresse IP est calculée ; l’adresse elle-même n’est pas conservée et l’empreinte est effacée après deux jours. Tant que l’envoi en ligne n’est pas en service, le formulaire prépare votre message dans votre propre logiciel de messagerie et rien n’est transmis au site.</p>
<h2>Lettre du matin</h2>
<p>L’inscription n’est pas encore ouverte : le formulaire actuel n’envoie ni n’enregistre aucune adresse. Lorsqu’elle le sera, cette page précisera le prestataire utilisé, la base légale (votre consentement) et la durée de conservation, et chaque envoi contiendra un lien de désinscription.</p>
<h2>Données techniques</h2>
<p>L’hébergeur traite des données techniques de connexion (adresse IP, type de navigateur, pages demandées) pour délivrer le site et le protéger. Pendant la prévisualisation, il s’agit de GitHub, Inc. ; votre navigateur charge aussi les fichiers de données publics du projet depuis les serveurs de GitHub (raw.githubusercontent.com). Ces données peuvent être traitées aux États-Unis.</p>
<h2>Personnes citées</h2>
<p>Les informations sur les dirigeants, élus et grandes fortunes proviennent de déclarations rendues publiques par les autorités (SEC, AMF, Chambre des représentants et Sénat des États-Unis) et d’estimations publiées par Forbes. Elles sont traitées à des fins d’information du public. Seules la fonction et les opérations déclarées sont reprises ; les proches personnes physiques d’un dirigeant ne sont pas nommés. Toute personne concernée peut demander une rectification ou exercer son droit d’opposition par ${form('donnees')}.</p>
<h2>Vos droits</h2>
<p>Vous disposez d’un droit d’accès, de rectification, d’effacement, d’opposition et de limitation sur les données vous concernant. Exercez-les par ${form('donnees')}. Vous pouvez aussi saisir la CNIL (cnil.fr).</p>`),
  ];
  return Object.fromEntries(pages);
}

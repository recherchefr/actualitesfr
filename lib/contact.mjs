// Page de contact : formulaire structuré (objet, coordonnées professionnelles, message, consentement) envoyé au
// Worker du formulaire (worker/contact) quand son adresse est fournie au build (CONTACT_ENDPOINT). Sans adresse,
// le formulaire prépare le même message dans la messagerie du visiteur : rien n'est perdu, rien n'est simulé.
import { esc } from './render.mjs';
import { CONTACT, layout } from './gabarit.mjs';

export const OBJETS = [
  ['pro', 'Offre pro ou démonstration', 'Banque privée, gestion de patrimoine, family office'],
  ['correction', 'Signaler une erreur', 'Une ligne s’écarte du document officiel'],
  ['reponse', 'Droit de réponse ou rectification', 'Vous êtes cité sur le site'],
  ['donnees', 'Données personnelles', 'Accès, opposition, effacement'],
  ['presse', 'Presse et partenariats', 'Journalistes, médias, sources de données'],
  ['autre', 'Autre demande', ''],
];

export const validEndpoint = u => (typeof u === 'string' && /^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9._~/-]*)?$/.test(u) ? u : null);

export function contactPage({ endpoint = null, root = '../' } = {}) {
  const url = validEndpoint(endpoint);
  const objets = OBJETS.map(([v, label, aide], i) => `<label class="choix"><input type="radio" name="objet" value="${v}"${i === 0 ? ' checked' : ''} required><span><b>${esc(label)}</b>${aide ? `<small>${esc(aide)}</small>` : ''}</span></label>`).join('\n');
  const body = `
<h1>Nous écrire</h1>
<p class="lead">Une demande professionnelle, une erreur à signaler, un droit de réponse : choisissez l’objet, la bonne personne la reçoit avec le contexte utile.</p>
<div class="contact-grille">
<form id="contact" class="form-pro" novalidate data-endpoint="${url ? esc(url) : ''}">
<fieldset>
<legend>Objet de votre demande</legend>
<div class="choix-grille">
${objets}
</div>
</fieldset>
<div class="champs">
<label class="champ"><span>Nom et prénom <em>requis</em></span><input name="nom" autocomplete="name" maxlength="120" required></label>
<label class="champ"><span>E-mail professionnel <em>requis</em></span><input name="email" type="email" autocomplete="email" maxlength="200" required></label>
<label class="champ"><span>Société ou cabinet</span><input name="societe" autocomplete="organization" maxlength="160"></label>
<label class="champ"><span>Fonction</span><input name="fonction" autocomplete="organization-title" maxlength="120"></label>
<label class="champ"><span>Téléphone</span><input name="telephone" type="tel" autocomplete="tel" maxlength="40" pattern="[+()0-9 .\\-]{6,40}"></label>
<label class="champ" id="champ-page" hidden><span>Page concernée</span><input name="page" type="url" maxlength="300" placeholder="https://"></label>
<label class="champ large"><span>Votre message <em>requis</em></span><textarea name="message" rows="7" minlength="20" maxlength="5000" required></textarea></label>
</div>
<div class="piege" aria-hidden="true"><label>Site web <input name="site_web" tabindex="-1" autocomplete="off"></label></div>
<input type="hidden" name="t0" value="">
<label class="consentement"><input type="checkbox" name="consentement" value="oui" required> <span>J’accepte que ces informations servent uniquement à traiter ma demande. Elles ne sont ni publiées ni cédées, et sont supprimées au plus tard 12 mois après réception. <a href="${root}confidentialite/">Politique de confidentialité</a>.</span></label>
<div class="envoi">
<button type="submit">Envoyer la demande</button>
<p class="muted small" id="mode-envoi">${url ? 'Envoi sécurisé ; une référence vous est donnée à l’envoi.' : 'Pendant la mise en service de l’envoi en ligne, votre logiciel de messagerie s’ouvre avec votre message déjà rédigé : il ne reste qu’à l’envoyer.'}</p>
</div>
<p class="retour" id="retour" role="status" aria-live="polite" hidden></p>
</form>
<aside class="contact-aide">
<h2>Ce qui se passe ensuite</h2>
<dl>
<dt>Offre pro</dt><dd>Indiquez votre métier et les sociétés ou dirigeants qui comptent pour vos clients : la démonstration se fait sur vos propres listes.</dd>
<dt>Erreur signalée</dt><dd>Chaque signalement est vérifié contre le document officiel. Une erreur de lecture est corrigée et datée, voir <a href="${root}corrections/">Corrections</a>.</dd>
<dt>Droit de réponse</dt><dd>Précisez la page et la ligne concernées : la demande est traitée en priorité.</dd>
<dt>Données personnelles</dt><dd>Seules la fonction et les déclarations publiques figurent sur le site. Vos droits : voir la <a href="${root}confidentialite/">politique de confidentialité</a>.</dd>
</dl>
<p class="muted small">Éditeur et coordonnées légales : <a href="${root}mentions-legales/">mentions légales</a>.</p>
</aside>
</div>
<script>
(function () {
  var f = document.getElementById('contact'); if (!f) return;
  var endpoint = f.getAttribute('data-endpoint');
  var ADRESSE = ${JSON.stringify(CONTACT)};
  var ALIAS = { professionnel: 'pro', pro: 'pro', demo: 'pro', correction: 'correction', reponse: 'reponse', rectification: 'reponse', donnees: 'donnees', presse: 'presse', autre: 'autre' };
  f.elements.t0.value = String(Date.now());
  var params = new URLSearchParams(location.search);
  var voulu = ALIAS[params.get('objet') || ''];
  if (voulu) { var r = f.querySelector('input[name="objet"][value="' + voulu + '"]'); if (r) r.checked = true; }
  if (params.get('page') && /^https:\\/\\//.test(params.get('page'))) f.elements.page.value = params.get('page');
  var champPage = document.getElementById('champ-page');
  function objet() { var c = f.querySelector('input[name="objet"]:checked'); return c ? c.value : 'autre'; }
  function majPage() { var o = objet(); champPage.hidden = !(o === 'correction' || o === 'reponse'); }
  f.addEventListener('change', majPage); majPage();
  var retour = document.getElementById('retour');
  var MESSAGES = { requis: 'Ce champ est requis.', longueur: 'Longueur non valide (message : 20 caractères au moins).', email: 'Adresse e-mail non valide.', telephone: 'Numéro de téléphone non valide.', page: 'Adresse de page non valide (https://).', consentement: 'Merci d’accepter le traitement de votre demande.', limite: 'Trop d’envois aujourd’hui depuis cette connexion. Réessayez demain.', origine: 'Envoi refusé.', format: 'Envoi illisible.' };
  function dire(t, ok) { retour.hidden = false; retour.textContent = t; retour.className = 'retour ' + (ok ? 'ok' : 'err'); }
  function libelle(v) { var c = f.querySelector('input[name="objet"][value="' + v + '"]'); return c ? c.parentNode.querySelector('b').textContent : v; }
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    f.querySelectorAll('[aria-invalid]').forEach(function (n) { n.removeAttribute('aria-invalid'); });
    if (!f.checkValidity()) {
      var premier = f.querySelector(':invalid'); if (premier) { premier.setAttribute('aria-invalid', 'true'); premier.focus(); }
      dire(premier && premier.name === 'consentement' ? MESSAGES.consentement : 'Vérifiez les champs signalés.', false); return;
    }
    var data = new URLSearchParams(new FormData(f)); data.set('objet', objet());
    if (!endpoint) {
      var corps = ['Objet : ' + libelle(objet()), 'Nom : ' + f.elements.nom.value, 'E-mail : ' + f.elements.email.value,
        f.elements.societe.value ? 'Société : ' + f.elements.societe.value : '', f.elements.fonction.value ? 'Fonction : ' + f.elements.fonction.value : '',
        f.elements.telephone.value ? 'Téléphone : ' + f.elements.telephone.value : '', f.elements.page.value ? 'Page : ' + f.elements.page.value : '',
        '', f.elements.message.value].filter(function (l, i) { return l !== '' || i === 7; }).join('\\n');
      location.href = 'mailto:' + ADRESSE + '?subject=' + encodeURIComponent('[Actualites.fr] ' + libelle(objet()) + ' : ' + f.elements.nom.value) + '&body=' + encodeURIComponent(corps);
      dire('Votre logiciel de messagerie s’ouvre avec votre message. Envoyez-le pour finaliser votre demande.', true); return;
    }
    var bouton = f.querySelector('button'); bouton.disabled = true; bouton.textContent = 'Envoi en cours';
    fetch(endpoint, { method: 'POST', body: data, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
      .then(function (res) { return res.json().then(function (j) { return { res: res, j: j }; }); })
      .then(function (x) {
        if (x.j && x.j.ok) { f.reset(); f.elements.t0.value = String(Date.now()); majPage(); dire('Demande reçue' + (x.j.reference ? ', référence ' + x.j.reference : '') + '. Merci.', true); }
        else { var champ = x.j && x.j.champ && f.elements[x.j.champ]; if (champ && champ.setAttribute) { champ.setAttribute('aria-invalid', 'true'); champ.focus(); } dire(MESSAGES[x.j && x.j.erreur] || 'Envoi impossible pour le moment. Réessayez dans quelques minutes.', false); }
      })
      .catch(function () { dire('Envoi impossible pour le moment. Réessayez dans quelques minutes.', false); })
      .then(function () { bouton.disabled = false; bouton.textContent = 'Envoyer la demande'; });
  });
})();
</script>`;
  return layout({ root, title: 'Nous écrire · Actualites.fr', description: 'Offre pro, signalement d’erreur, droit de réponse, données personnelles, presse : écrire à la rédaction d’Actualites.fr.', canonicalPath: 'contact/', body, kicker: 'Actualités financières : nous écrire' });
}

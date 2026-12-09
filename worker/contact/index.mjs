// Formulaire de contact d'Actualites.fr : Worker Cloudflare (offre gratuite) et base D1, sans KV.
// Reçoit les messages du formulaire contact/, les valide, les conserve dans D1 et répond en JSON.
// Aucune adresse IP n'est conservée : la limitation d'envoi repose sur une empreinte quotidienne salée.
// Aucun e-mail n'est envoyé. Lecture des messages : console D1 de Cloudflare, ou GET /messages avec le jeton
// ADMIN_TOKEN (secret du Worker).
// Fichier autonome (téléversé seul par .github/workflows/contact.yml) : n'importe rien.

export const OBJETS = {
  pro: 'Offre pro ou démonstration',
  correction: 'Signaler une erreur',
  reponse: 'Droit de réponse ou rectification',
  donnees: 'Données personnelles (accès, opposition, effacement)',
  presse: 'Presse et partenariats',
  autre: 'Autre demande',
};
export const LIMITES = { parJour: 5, delaiMinMs: 3000, conservationJours: 365 };

const CHAMPS = {
  nom: { max: 120, requis: true },
  email: { max: 200, requis: true },
  societe: { max: 160 },
  fonction: { max: 120 },
  telephone: { max: 40 },
  page: { max: 300 },
  message: { max: 5000, min: 20, requis: true },
};
const EMAIL = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;

const clean = v => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

// Validation d'un envoi : { ok, valeurs } ou { ok: false, erreur, champ }.
export function valider(entree, { maintenant = Date.now() } = {}) {
  if (clean(entree.site_web)) return { ok: false, erreur: 'refuse', champ: null };
  const t0 = Number(entree.t0);
  if (!Number.isFinite(t0) || maintenant - t0 < LIMITES.delaiMinMs || maintenant - t0 > 86_400_000) return { ok: false, erreur: 'delai', champ: null };
  const objet = clean(entree.objet);
  if (!Object.hasOwn(OBJETS, objet)) return { ok: false, erreur: 'objet', champ: 'objet' };
  const valeurs = { objet };
  for (const [nom, regle] of Object.entries(CHAMPS)) {
    const v = clean(entree[nom]);
    if (regle.requis && !v) return { ok: false, erreur: 'requis', champ: nom };
    if (v.length > regle.max || (regle.min && v.length < regle.min)) return { ok: false, erreur: 'longueur', champ: nom };
    valeurs[nom] = v || null;
  }
  if (!EMAIL.test(valeurs.email)) return { ok: false, erreur: 'email', champ: 'email' };
  if (valeurs.telephone && !/^[+()0-9 .-]{6,40}$/.test(valeurs.telephone)) return { ok: false, erreur: 'telephone', champ: 'telephone' };
  if (valeurs.page && !/^https:\/\/[^\s]+$/.test(valeurs.page)) return { ok: false, erreur: 'page', champ: 'page' };
  if (clean(entree.consentement) !== 'oui') return { ok: false, erreur: 'consentement', champ: 'consentement' };
  return { ok: true, valeurs };
}

async function empreinte(ip, jour, sel) {
  const data = new TextEncoder().encode(`${sel}|${jour}|${ip}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function origineAutorisee(request, env) {
  const origin = request.headers.get('Origin') || '';
  const liste = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return liste.includes(origin) ? origin : null;
}

function reponse(corps, statut, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (origin) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' });
  return new Response(JSON.stringify(corps), { status: statut, headers });
}

async function lireCorps(request) {
  const type = request.headers.get('Content-Type') || '';
  const brut = await request.text();
  if (brut.length > 20_000) return null;
  if (type.includes('application/json')) { try { return JSON.parse(brut); } catch { return null; } }
  return Object.fromEntries(new URLSearchParams(brut));
}

export async function recevoir(request, env, { maintenant = Date.now() } = {}) {
  const origin = origineAutorisee(request, env);
  if (!origin) return reponse({ ok: false, erreur: 'origine' }, 403, null);
  const entree = await lireCorps(request);
  if (!entree || typeof entree !== 'object') return reponse({ ok: false, erreur: 'format' }, 400, origin);
  const v = valider(entree, { maintenant });
  // Pot de miel et envoi trop rapide : réponse neutre, rien n'est conservé.
  if (!v.ok && (v.erreur === 'refuse' || v.erreur === 'delai')) return reponse({ ok: true, reference: null }, 200, origin);
  if (!v.ok) return reponse(v, 422, origin);
  const jour = new Date(maintenant).toISOString().slice(0, 10);
  const cle = await empreinte(request.headers.get('CF-Connecting-IP') || 'inconnue', jour, env.SALT || 'sel-non-configure');
  const ligne = await env.DB.prepare('SELECT n FROM limites WHERE cle = ? AND jour = ?').bind(cle, jour).first();
  if ((ligne?.n || 0) >= LIMITES.parJour) return reponse({ ok: false, erreur: 'limite' }, 429, origin);
  await env.DB.prepare('INSERT INTO limites (cle, jour, n) VALUES (?, ?, 1) ON CONFLICT(cle, jour) DO UPDATE SET n = n + 1').bind(cle, jour).run();
  const id = crypto.randomUUID();
  const x = v.valeurs;
  await env.DB.prepare('INSERT INTO messages (id, recu_le, objet, nom, email, societe, fonction, telephone, page, message, origine, statut) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, new Date(maintenant).toISOString(), x.objet, x.nom, x.email, x.societe, x.fonction, x.telephone, x.page, x.message, origin, 'nouveau').run();
  return reponse({ ok: true, reference: id.slice(0, 8).toUpperCase() }, 201, origin);
}

export async function purger(env, { maintenant = Date.now() } = {}) {
  const avant = new Date(maintenant - LIMITES.conservationJours * 86_400_000).toISOString();
  const hier = new Date(maintenant - 2 * 86_400_000).toISOString().slice(0, 10);
  await env.DB.prepare('DELETE FROM messages WHERE recu_le < ?').bind(avant).run();
  await env.DB.prepare('DELETE FROM limites WHERE jour < ?').bind(hier).run();
}

async function lister(request, env) {
  const jeton = String(env.ADMIN_TOKEN || '');
  const recu = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (jeton.length < 32 || recu !== jeton) return reponse({ ok: false, erreur: 'non_autorise' }, 401, null);
  const { results } = await env.DB.prepare('SELECT id, recu_le, objet, nom, email, societe, fonction, telephone, page, message, statut FROM messages ORDER BY recu_le DESC LIMIT 200').all();
  return reponse({ ok: true, messages: results }, 200, null);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/contact' && request.method === 'OPTIONS') {
      const origin = origineAutorisee(request, env);
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } });
    }
    if (url.pathname === '/contact' && request.method === 'POST') return recevoir(request, env);
    if (url.pathname === '/messages' && request.method === 'GET') return lister(request, env);
    if (url.pathname === '/sante') return reponse({ ok: true }, 200, null);
    return reponse({ ok: false, erreur: 'introuvable' }, 404, null);
  },
  async scheduled(_event, env) {
    await purger(env);
  },
};

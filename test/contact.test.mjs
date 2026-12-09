// Formulaire de contact : validation, pot de miel, délai minimal, origine, limitation quotidienne sans IP conservée,
// purge ; requêtes SQL exécutées sur le schéma réel (SQLite intégré à Node, équivalent de D1 pour ces requêtes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker, { LIMITES, OBJETS, purger, valider } from '../worker/contact/index.mjs';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* Node sans SQLite intégré */ }
const noSqlite = DatabaseSync ? false : 'node:sqlite absent';

// Adaptateur minimal reproduisant l'interface D1 utilisée par le Worker.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/contact/schema.sql', import.meta.url), 'utf8'));
  return {
    raw: db,
    prepare(sql) {
      const st = db.prepare(sql);
      const bound = args => ({
        first: async () => st.get(...args) ?? null,
        run: async () => { st.run(...args); return { success: true }; },
        all: async () => ({ results: st.all(...args) }),
      });
      return { bind: (...args) => bound(args), ...bound([]) };
    },
  };
}

const T = Date.parse('2026-12-09T22:00:00Z');
const base = { objet: 'pro', nom: 'Camille Martin', email: 'camille@cabinet.example', societe: 'Cabinet exemple', message: 'Nous voulons suivre les cessions de nos clients dirigeants.', consentement: 'oui', site_web: '', t0: String(T - 10_000) };
const env = db => ({ DB: db, ALLOWED_ORIGINS: 'https://recherchefr.github.io,https://actualites.fr', SALT: 'sel-de-test', ADMIN_TOKEN: 'x'.repeat(40) });
// Envois reçus « maintenant » par le Worker : formulaire affiché 10 secondes plus tôt.
const live = extra => ({ ...base, t0: String(Date.now() - 10_000), ...extra });
const post = (body, { origin = 'https://recherchefr.github.io', ip = '203.0.113.7' } = {}) => new Request('https://contact.example.workers.dev/contact', {
  method: 'POST', body: new URLSearchParams(body).toString(),
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin, 'CF-Connecting-IP': ip },
});

test('Validation : champs requis, longueurs, adresse, consentement, objet connu', () => {
  assert.deepEqual(Object.keys(OBJETS), ['pro', 'correction', 'reponse', 'donnees', 'presse', 'autre']);
  assert.equal(valider(base, { maintenant: T }).ok, true);
  assert.deepEqual(valider({ ...base, email: 'pas-une-adresse' }, { maintenant: T }), { ok: false, erreur: 'email', champ: 'email' });
  assert.deepEqual(valider({ ...base, message: 'trop court' }, { maintenant: T }), { ok: false, erreur: 'longueur', champ: 'message' });
  assert.deepEqual(valider({ ...base, consentement: '' }, { maintenant: T }), { ok: false, erreur: 'consentement', champ: 'consentement' });
  assert.deepEqual(valider({ ...base, objet: 'spam' }, { maintenant: T }), { ok: false, erreur: 'objet', champ: 'objet' });
  assert.deepEqual(valider({ ...base, page: 'javascript:alert(1)' }, { maintenant: T }), { ok: false, erreur: 'page', champ: 'page' });
  assert.equal(valider({ ...base, site_web: 'http://spam' }, { maintenant: T }).erreur, 'refuse');
  assert.equal(valider({ ...base, t0: String(T - 500) }, { maintenant: T }).erreur, 'delai');
});

test('Réception : message conservé, référence renvoyée, origine contrôlée, aucune IP stockée', { skip: noSqlite }, async () => {
  const db = d1();
  const res = await worker.fetch(post(live()), env(db));
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://recherchefr.github.io');
  const corps = await res.json();
  assert.match(corps.reference, /^[0-9A-F]{8}$/);
  const rows = db.raw.prepare('SELECT * FROM messages').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].objet, 'pro');
  assert.equal(rows[0].email, 'camille@cabinet.example');
  assert.ok(!JSON.stringify(db.raw.prepare('SELECT * FROM limites').all()).includes('203.0.113.7'), 'IP jamais conservée');
  assert.equal((await worker.fetch(post(live(), { origin: 'https://evil.example' }), env(db))).status, 403);
  const bad = await worker.fetch(post(live({ email: 'x' })), env(db));
  assert.equal(bad.status, 422);
  assert.equal((await bad.json()).champ, 'email');
});

test('Pot de miel et envoi trop rapide : réponse neutre, rien conservé ; limite quotidienne par empreinte', { skip: noSqlite }, async () => {
  const db = d1();
  assert.equal((await worker.fetch(post(live({ site_web: 'http://spam.example' })), env(db))).status, 200);
  assert.equal((await worker.fetch(post({ ...base, t0: String(Date.now()) }), env(db))).status, 200);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 0);
  for (let i = 0; i < LIMITES.parJour; i++) assert.equal((await worker.fetch(post(live()), env(db))).status, 201);
  assert.equal((await worker.fetch(post(live()), env(db))).status, 429);
  assert.equal((await worker.fetch(post(live(), { ip: '198.51.100.9' }), env(db))).status, 201, 'autre visiteur');
});

test('Lecture protégée par jeton, purge des messages anciens', { skip: noSqlite }, async () => {
  const db = d1();
  await worker.fetch(post(live()), env(db));
  const refus = await worker.fetch(new Request('https://c.example/messages'), env(db));
  assert.equal(refus.status, 401);
  const ok = await worker.fetch(new Request('https://c.example/messages', { headers: { Authorization: 'Bearer ' + 'x'.repeat(40) } }), env(db));
  assert.equal((await ok.json()).messages.length, 1);
  await purger(env(db), { maintenant: Date.now() + (LIMITES.conservationJours + 1) * 86_400_000 });
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 0);
});

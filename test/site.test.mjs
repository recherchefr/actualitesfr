// Site : pied de page commun, pages institutionnelles, page des élus américains (PTR réels), page des milliardaires
// (rattachement prudent des déclarations), assemblage complet sans données.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { congresRows, memberName, parsePTRText, ptrURL } from '../lib/congres.mjs';
import { pdfToText } from '../lib/pdf.mjs';
import { circonscription, elusData, elusHome, elusPage, fourchette } from '../lib/elus.mjs';
import { billionaireOf, declarations, displayName, loadForbes, loadLinks } from '../lib/milliardaires.mjs';
import { institutionPages } from '../lib/institution.mjs';
import { footer, layout } from '../lib/gabarit.mjs';
import { buildSite } from '../lib/site.mjs';

const ROOT = new URL('../', import.meta.url);
const read = rel => readFileSync(new URL(rel, ROOT), 'utf8');
const forbes = loadForbes(read('data/forbes2026-top200.psv'), read('data/milliardaires-groupes.psv'));
const linksConfig = JSON.parse(read('config/milliardaires.json'));
const links = loadLinks(linksConfig);
const noPdftotext = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return false; } catch { return 'pdftotext absent'; } })();
const EM_DASH = '—';

test('Pied de page commun : rubriques, méthode, pages légales, éditeur, avertissements', () => {
  const f = footer('../');
  for (const href of ['../elus/', '../milliardaires/', '../methode/', '../sources/', '../corrections/', '../mentions-legales/', '../cgu/', '../confidentialite/', '../a-propos/', '../contact/', '../intelligence/']) {
    assert.ok(f.includes(`href="${href}"`), href);
  }
  assert.ok(!f.includes('mailto:'), 'adresse remplacée par le formulaire');
  assert.match(f, /DeepSci Labs LLC/);
  assert.match(f, /ni un conseil en investissement ni une recommandation/);
  assert.match(f, /13107\(c\)/);
  assert.match(f, /aucun cookie/);
  assert.ok(layout({ root: '../', title: 't', description: 'd', body: '' }).includes('class="pied"'));
  assert.ok(!f.includes(EM_DASH));
});

test('Pages institutionnelles : sept pages, éditeur, hébergeurs, limites d’usage des données des élus', () => {
  const sources = JSON.parse(read('config/sources.json'));
  const pages = institutionPages({ sources: sources.sources.filter(s => s.status !== 'disabled'), checkedOn: sources.checkedOn });
  assert.deepEqual(Object.keys(pages).sort(), ['a-propos', 'cgu', 'confidentialite', 'corrections', 'mentions-legales', 'methode', 'sources'].map(p => p + '/index.html').sort());
  const ml = pages['mentions-legales/index.html'];
  assert.match(ml, /2025-001763387/);
  assert.match(ml, /Pierre Thoney, en qualité de représentant légal/);
  assert.match(ml, /GitHub, Inc\./);
  assert.match(ml, /Cloudflare, Inc\., 101 Townsend Street/);
  assert.match(pages['cgu/index.html'], /13107\(c\)/);
  assert.match(pages['confidentialite/index.html'], /ne dépose aucun cookie/);
  assert.match(pages['sources/index.html'], /Clerk of the House/);
  assert.ok(!pages['sources/index.html'].includes('X API'), 'source désactivée absente');
  assert.match(pages['corrections/index.html'], /Aucune correction publiée à ce jour/);
  for (const html of Object.values(pages)) assert.ok(!html.includes(EM_DASH));
  // Adresse électronique seulement dans les mentions légales (LCEN) ; ailleurs, le formulaire.
  for (const [p, html] of Object.entries(pages)) {
    const n = (html.match(/mailto:contact@actualites\.fr/g) || []).length;
    assert.equal(n, p === 'mentions-legales/index.html' ? 1 : 0, p);
  }
  assert.match(pages['corrections/index.html'], /href="\.\.\/contact\/\?objet=correction"/);
  assert.match(pages['confidentialite/index.html'], /supprimées automatiquement au plus tard 12 mois/);
});

test('Contact : formulaire structuré, envoi en ligne si le Worker est fourni, messagerie sinon', async () => {
  const { contactPage, validEndpoint } = await import('../lib/contact.mjs');
  const sans = contactPage({});
  assert.match(sans, /data-endpoint=""/);
  assert.match(sans, /votre logiciel de messagerie s’ouvre/);
  for (const v of ['pro', 'correction', 'reponse', 'donnees', 'presse', 'autre']) assert.match(sans, new RegExp(`name="objet" value="${v}"`));
  assert.match(sans, /name="site_web"/);
  assert.match(sans, /name="consentement" value="oui" required/);
  const avec = contactPage({ endpoint: 'https://actualites-contact.exemple.workers.dev/contact' });
  assert.match(avec, /data-endpoint="https:\/\/actualites-contact\.exemple\.workers\.dev\/contact"/);
  assert.match(avec, /une référence vous est donnée/);
  assert.equal(validEndpoint('javascript:alert(1)'), null);
  assert.equal(validEndpoint('http://x.example/contact'), null);
  assert.ok(!sans.includes(EM_DASH) && !avec.includes(EM_DASH));
});

test('Intelligence Pro : fonctions par statut, aucune alerte annoncée, couverture et état des sources', async () => {
  const { intelligencePage, FONCTIONS } = await import('../lib/intelligence.mjs');
  const html = intelligencePage({
    couverture: { releve: '2026-12-09T21:21:56Z', societes: 318, declarants: 504, documentsSec: 1078, documentsAmf: 100, rapportsElus: 20, fortunes: 35 },
    status: { sources: { sec: { status: 'ok', lastSuccess: '2026-12-09T21:21:56Z' }, senate: { status: 'erreur', lastSuccess: null } } },
  });
  assert.match(html, /Aucune alerte n’est envoyée aujourd’hui/);
  assert.match(html, /En préparation, pas encore commercialisée/);
  assert.match(html, /1\s078/);
  assert.match(html, /etat-ok/);
  assert.match(html, /etat-erreur/);
  assert.match(html, /href="\.\.\/contact\/\?objet=pro"/);
  assert.ok(FONCTIONS.some(([e, t]) => e === 'preparation' && /Alertes/.test(t)));
  assert.ok(!html.includes(EM_DASH));
});

test('Élus : nom sans civilité, circonscription, fourchette légale', () => {
  assert.equal(memberName('John J Mr McGuire'), 'John J McGuire');
  assert.equal(memberName('Hon. Carol Devine Miller'), 'Carol Devine Miller');
  assert.equal(circonscription('WV01'), 'Virginie-Occidentale, 1re circonscription');
  assert.equal(circonscription('WY00'), 'Wyoming, siège unique');
  assert.equal(circonscription('CA16'), 'Californie, 16e circonscription');
  assert.equal(fourchette({ montantMin: 1001, montantMax: 15000 }).replace(/\s/g, ' '), 'de 1 001 $ à 15 000 $');
  assert.equal(fourchette({ montantMin: 1000000, montantMax: null, montantPlus: true }).replace(/\s/g, ' '), 'plus de 1 000 000 $');
});

test('Élus : page publique sur PTR réels, avertissement 13107(c), liens vers le Clerk uniquement', { skip: noPdftotext }, async () => {
  const rows = [];
  const docs = {};
  for (const [id, filingDate, member] of [['20037987', '2026-12-07', { first: 'Carol Devine', last: 'Miller', stateDst: 'WV01' }], ['20036879', '2026-12-03', { first: 'Sheri', last: 'Biggs', stateDst: 'SC03' }]]) {
    const doc = parsePTRText(await pdfToText(readFileSync(new URL(`fixtures/house/ptr-${id}.pdf`, ROOT)), { layout: true }));
    rows.push(...congresRows(doc, { docId: id, year: 2026, filingDate, url: ptrURL(2026, id), member }));
    docs[id] = { status: 'ok' };
  }
  docs['8221000'] = { status: 'illisible', url: 'https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/8221000.pdf', filingDate: '2026-12-01', member: 'Exemple Papier', stateDst: 'TX02' };
  const data = elusData(rows, docs, { nowIso: '2026-12-09T12:00:00Z' });
  assert.equal(data.recent.length, 11);
  assert.equal(data.rapportsLus, 2);
  assert.equal(data.illisibles.length, 1);
  assert.equal(data.recent[0].member.name, 'Carol Devine Miller');
  const html = elusPage(data, { tickers: new Map([['CVX', 'chevron']]) });
  assert.match(html, /13107\(c\)/);
  assert.match(html, /Virginie-Occidentale, 1re circonscription/);
  assert.match(html, /href="\.\.\/societe\/chevron\/">CVX/);
  assert.match(html, /plus de 1\s000\s000 \$/);
  assert.match(html, /Rapports déposés sur papier/);
  assert.match(html, /Sénat/);
  assert.ok(!html.includes(EM_DASH));
  for (const [, href] of html.matchAll(/href="(https?:[^"]+)"/g)) assert.match(href, /^https:\/\/(disclosures-clerk\.house\.gov\/public_disc\/|raw\.githubusercontent\.com\/recherchefr\/actualitesfr\/donnees\/)/, href);
  const home = elusHome(data);
  assert.equal(home.achatsRecents.length + home.ventesRecents.length <= 10, true);
  assert.ok(home.ventesRecents.every(o => o.direction === 'vente'));
  assert.doesNotMatch(JSON.stringify(home) + html, /\b(party|républicain|démocrate|republican|democrat)/i, 'aucune étiquette partisane');
});

test('Classement Forbes : 200 fortunes, adresses des fiches, groupes ; configuration cohérente', () => {
  assert.equal(forbes.length, 200);
  const brin = forbes.find(b => b.name === 'Sergey Brin');
  assert.equal(brin.url, 'https://actualites.fr/milliardaires/sergey-brin/');
  assert.deepEqual(brin.groupes, ['Google', 'Alphabet']);
  assert.equal(displayName('Francoise Bettencourt Meyers & family'), 'Françoise Bettencourt Meyers et famille');
  assert.equal(forbes[0].pays, 'États-Unis');
  const names = new Set(forbes.map(b => b.name));
  for (const [name, entries] of Object.entries(linksConfig.sec)) {
    assert.ok(names.has(name), name);
    for (const e of entries) assert.match(e.cik, /^\d{10}$/);
  }
  for (const name of Object.keys(linksConfig.amf)) assert.ok(names.has(name) && / & family$/.test(name), name);
  for (const g of linksConfig.groupes) for (const n of g.milliardaires) assert.ok(names.has(n), n);
});

test('Milliardaires : rattachement par CIK, déclaration conjointe signalée, famille AMF seulement sur son groupe', () => {
  const sec = (owners, extra = {}) => ({ id: 'x' + Math.random(), source: 'sec', accession: 'a1', code: 'G', codeLabel: 'Donation', acquiredDisposed: 'D', date: '2026-11-30', filingDate: '2026-12-02', shares: 10, value: null, issuer: { cik: '0001652044', name: 'Alphabet Inc.' }, owners, ...extra });
  const brin = sec([{ cik: '0001295032', name: 'Sergey Brin' }]);
  assert.equal(billionaireOf(brin, links), 'Sergey Brin');
  const joint = sec([{ cik: '0009999999', name: 'BCP 8 Holdings Mozart Manager L.L.C.' }, { cik: '0001070844', name: 'SCHWARZMAN STEPHEN A' }], { accession: 'a2', code: 'S', ownership: 'indirecte' });
  assert.equal(billionaireOf(joint, links), 'Stephen Schwarzman');
  assert.equal(billionaireOf(sec([{ cik: '0001675503', name: 'Walton Steuart L' }]), links), null, 'un proche n’est pas rattaché');
  const amf = (issuer, owner) => ({ id: 'y' + Math.random(), source: 'amf', issuer: { name: issuer }, owners: [{ name: owner }] });
  assert.equal(billionaireOf(amf('LVMH MOET HENNESSY LOUIS VUITTON', 'Antoine Arnault'), links), 'Bernard Arnault & family');
  assert.equal(billionaireOf(amf('CARREFOUR', 'Bernard Arnault'), links), null, 'hors du groupe familial');
  assert.equal(billionaireOf(amf("L'OREAL", 'Jean-Victor Meyers'), links), 'Francoise Bettencourt Meyers & family');
  assert.equal(billionaireOf(amf('KERING', 'Jean Dupont'), links), null);
  const decl = declarations([brin, { ...brin, id: 'b2', shares: 5 }, joint], links);
  assert.equal(decl.length, 2);
  assert.equal(decl.find(d => d.name === 'Sergey Brin').shares, 15);
  assert.equal(decl.find(d => d.name === 'Stephen Schwarzman').declarant, 'déclaration conjointe avec BCP 8 Holdings Mozart Manager L.L.C.');
});

test('Assemblage sans données : pages vides explicites, jamais inventées', () => {
  const { files, stats } = buildSite({
    state: {}, nowIso: '2026-12-09T12:00:00Z', portfolio: JSON.parse(read('config/portfolio.json')), forbes, linksConfig,
    sources: JSON.parse(read('config/sources.json')),
  });
  assert.equal(stats.elus, 0);
  assert.equal(stats.milliardaires, 0);
  assert.match(files['elus/index.html'], /Aucun rapport lu pour l’instant/);
  assert.match(files['milliardaires/index.html'], /Aucune déclaration lue pour ces fortunes/);
  assert.match(files['milliardaires/index.html'], /Sergey Brin/);
  assert.deepEqual(JSON.parse(files['milliardaires/index.json']).declarations, []);
  for (const p of ['mentions-legales/index.html', 'cgu/index.html', 'confidentialite/index.html', 'societes/index.html']) assert.ok(files[p], p);
  for (const html of Object.values(files)) assert.ok(!String(html).includes(EM_DASH));
});

test('Build : le pied de page commun remplace celui de la home', () => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'site-'));
  try {
    execFileSync(process.execPath, [new URL('scripts/build.mjs', ROOT).pathname, '--out', out], { stdio: 'ignore' });
    const home = readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.equal((home.match(/<footer/g) || []).length, 1);
    assert.match(home, /class="pied"/);
    assert.match(home, /href="mentions-legales\/"/);
    for (const p of ['elus/index.html', 'milliardaires/index.html', 'mentions-legales/index.html', 'methode/index.html', 'contact/index.html', 'intelligence/index.html']) assert.ok(existsSync(path.join(out, p)), p);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

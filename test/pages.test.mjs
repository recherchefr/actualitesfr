// Pages générées et lettre du matin. Les déclarations AMF sont les PDF réels de fixtures/amf (liste BDIF du
// 9 déc. 2026). Sont fictifs et signalés : la ligne « <script> » du test d'échappement et les deux lignes du test
// de rapprochement des homonymes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { runCollection } from '../lib/pipeline.mjs';
import { buildDirectory, buildPages, byDeclarant, letterWindow, parisClock } from '../lib/pages.mjs';
import { aggregateByFiling } from '../lib/form4.mjs';

const noPdftotext = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return false; } catch { return 'pdftotext absent'; } })();
const amfDir = new URL('../fixtures/amf/', import.meta.url);

function fakeClient(routes) {
  const stats = { requests: 0, bytes: 0 };
  const route = url => {
    stats.requests++;
    for (const [pattern, handler] of routes) if (url.includes(pattern)) return handler(url);
    throw Object.assign(new Error('unexpected ' + url), { code: 'test' });
  };
  return { stats, getJSON: async url => route(url), getText: async url => route(url), getBuffer: async url => route(url) };
}

function amfClient(keep) {
  const full = JSON.parse(readFileSync(new URL('liste-bdif-dd-20261209.json', amfDir), 'utf8'));
  const body = { ...full, result: full.result.filter(i => keep.includes(i.numero)) };
  return fakeClient([
    ['/back/api/v1/informations', () => body],
    ['/back/api/v1/documents/', url => readFileSync(new URL(/(\d{4}DD\d+)\//.exec(url)[1] + '.pdf', amfDir))],
    ['api.gleif.org', () => ({ data: [] })],
  ]);
}

test('Lettre : heure de Paris et période couverte (lundi : vendredi à dimanche ; week-end : pas de lettre)', () => {
  assert.deepEqual(parisClock('2026-12-10T05:17:00Z'), { date: '2026-12-10', hour: 6, weekday: 'Thu' });
  assert.equal(parisClock('2026-07-01T04:30:00Z').hour, 6, 'heure d’été');
  assert.equal(parisClock('2026-12-09T23:30:00Z').date, '2026-12-10');
  assert.deepEqual(letterWindow('2026-12-10'), { from: '2026-12-09', to: '2026-12-09' });
  assert.deepEqual(letterWindow('2026-12-14'), { from: '2026-12-11', to: '2026-12-13' });
  assert.equal(letterWindow('2026-12-12'), null);
});

test('Lettre du matin arrêtée à 6 h (Paris) sur déclarations AMF réelles, jamais réécrite ; pages générées', { skip: noPdftotext }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-lettre-'));
  const portfolioFile = path.join(dir, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  const keep = ['2026DD1165147', '2026DD1165220', '2026DD1164894', '2026DD1164867', '2026DD1164861'];
  const client = amfClient(keep);
  const env = { INSIDER_MARKET: '0' };

  // 5 h 17 à Paris : trop tôt.
  const early = await runCollection({ stateDir: dir, nowIso: '2026-12-10T04:17:00Z', client, portfolioFile, env });
  assert.equal(early.summary.lettre, null);
  // 6 h 17 : lettre du jeudi 10 déc., déclarations publiées le 9.
  const run = await runCollection({ stateDir: dir, nowIso: '2026-12-10T05:17:00Z', client, portfolioFile, env });
  assert.equal(run.summary.lettre, '2026-12-10');
  const file = path.join(dir, 'public/lettres/2026-12-10.json');
  const letter = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(letter.periode, { from: '2026-12-09', to: '2026-12-09' });
  assert.equal(letter.france.declarations, 4, 'Dassault du 8 déc. hors période');
  assert.deepEqual(letter.france.cessions.map(c => [c.issuer.name, c.value]), [["L'AIR LIQUIDE", 13861444.68], ['DASSAULT SYSTEMES', 470000]]);
  assert.deepEqual(letter.france.achats.map(c => c.issuer.name), ['NEXANS']);
  assert.equal(letter.france.remises, 1, 'Wendel : remise d’actions de performance, pas un achat');
  assert.ok(letter.france.cessions[1].flags.includes('lie_plan'));
  assert.equal(letter.sources.sec.statut, 'desactive');
  assert.equal(letter.sources.amf.enRetard, false);
  for (const c of [...letter.france.cessions, ...letter.france.achats]) for (const u of c.urls) assert.match(u, /^https:\/\/bdif\.amf-france\.org\/back\/api\/v1\/documents\//);

  // Passage suivant : la lettre arrêtée n'est pas réécrite.
  await writeFile(file, JSON.stringify({ ...letter, marqueur: 'inchangé' }));
  const later = await runCollection({ stateDir: dir, nowIso: '2026-12-10T06:17:00Z', client, portfolioFile, env });
  assert.equal(later.summary.lettre, null);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).marqueur, 'inchangé');

  // Pages générées depuis l'état et la lettre.
  const state = JSON.parse(await readFile(path.join(dir, 'state/records.json'), 'utf8'));
  const rows = Object.values(state.insiders);
  // Ligne fictive : nom d'émetteur hostile, pour vérifier l'échappement.
  rows.push({ ...rows.find(r => r.issuer.name === 'NEXANS'), id: 'test:xss', accession: '2026DD0000001', issuer: { name: '<script>alert(1)</script>', lei: null, isin: null } });
  const { files, stats } = buildPages({ rows, letters: [letter], portfolio: { companies: [] }, billionaires: {}, nowIso: '2026-12-10T06:17:00Z' });
  assert.equal(stats.lettres, 1);
  const airLiquide = files['societe/l-air-liquide/index.html'];
  assert.ok(airLiquide, 'page société Air Liquide');
  assert.match(airLiquide, /1 cession pour 13\s861\s445\s€/);
  assert.match(airLiquide, /href="\.\.\/\.\.\/dirigeant\/benoit-potier\/"/);
  assert.ok(files['dirigeant/benoit-potier/index.html'].includes('PRESIDENT DU CONSEIL D'));
  const wendel = files['societe/wendel/index.html'];
  assert.match(wendel, /aucun achat/);
  assert.match(wendel, /Autres opérations déclarées[\s\S]*Remise d’actions gratuites ou de performance/);
  const lettre = files['lettre/2026-12-10/index.html'];
  assert.match(lettre, /À retenir/);
  assert.match(files['lettre/index.html'], /Lettre du 10 déc\. 2026/);
  assert.match(files['lettre/2026-12-10/lettre.md'], /\*\*L'AIR LIQUIDE\*\* · 13\s861\s445\s€/);
  const all = Object.values(files).join('\n');
  assert.ok(!all.includes('\u2014'), 'tiret cadratin interdit');
  assert.ok(!all.includes('<script>alert'), 'échappement');
  assert.ok(all.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  // Liens externes : documents officiels, fiches actualites.fr et nos propres données publiques uniquement.
  for (const [, href] of all.matchAll(/href="(https?:[^"]+)"/g)) assert.match(href, /^https:\/\/(www\.sec\.gov|bdif\.amf-france\.org|actualites\.fr|raw\.githubusercontent\.com\/recherchefr\/actualitesfr\/donnees)\//, href);
  const index = JSON.parse(files['societes/index.json']);
  assert.ok(Object.values(index.societes).includes('l-air-liquide'));
  assert.ok(Object.values(index.dirigeants).includes('benoit-potier'));
});

test('Lettre : SEC en retard, attente jusqu’à 10 h puis publication avec avertissement', { skip: noPdftotext }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-lettre-retard-'));
  const portfolioFile = path.join(dir, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  const client = amfClient(['2026DD1165147']);
  // SEC activée (contact fourni) mais sans aucun succès : en retard.
  const env = { INSIDER_MARKET: '0', SEC_USER_AGENT: 'Test Org test@example.org' };
  const at7 = await runCollection({ stateDir: dir, nowIso: '2026-12-10T06:17:00Z', client, portfolioFile, env });
  assert.equal(at7.summary.lettre, null);
  const at10 = await runCollection({ stateDir: dir, nowIso: '2026-12-10T09:17:00Z', client, portfolioFile, env });
  assert.equal(at10.summary.lettre, '2026-12-10');
  const letter = JSON.parse(await readFile(path.join(dir, 'public/lettres/2026-12-10.json'), 'utf8'));
  assert.equal(letter.sources.sec.enRetard, true);
  const { files } = buildPages({ rows: [], letters: [letter], portfolio: { companies: [] }, billionaires: {}, nowIso: '2026-12-10T09:17:00Z' });
  assert.match(files['lettre/2026-12-10/index.html'], /Collecte incomplète au moment d’arrêter la lettre : SEC/);
  assert.deepEqual(await readdir(path.join(dir, 'public/lettres')), ['2026-12-10.json']);
});

test('Rapprochement prudent : homonymes AMF de deux sociétés séparés ; déclarations répétées regroupées dans la lettre', () => {
  // Lignes fictives (structure des lignes AMF réelles).
  const row = (id, issuer, lei, value, date) => ({
    id, source: 'amf', accession: id, filingDate: '2026-12-09', date, direction: 'vente', code: 'AMF', codeLabel: 'Cession sur le marché',
    shares: 100, price: value / 100, value, currency: 'Euro', flags: [], url: `https://bdif.amf-france.org/back/api/v1/documents/2026/${id}/A.pdf`,
    issuer: { name: issuer, lei, isin: null }, owners: [{ cik: 'Jean MARTIN', name: 'Jean MARTIN', roles: ['Administrateur'] }],
  });
  const rows = [row('2026DD0000001', 'SOCIETE A', 'LEIA0000000000000001', 1000, '2026-12-07'),
    row('2026DD0000002', 'SOCIETE A', 'LEIA0000000000000001', 3000, '2026-12-08'),
    row('2026DD0000003', 'SOCIETE B', 'LEIB0000000000000001', 500, '2026-12-08')];
  const dir = buildDirectory(rows);
  assert.equal(dir.people.size, 2, 'même nom, sociétés différentes : deux déclarants');
  assert.deepEqual([...dir.people.values()].map(p => p.slug).sort(), ['jean-martin-societe-a', 'jean-martin-societe-b']);
  const merged = byDeclarant(aggregateByFiling(rows));
  const a = merged.find(g => g.issuer.name === 'SOCIETE A');
  assert.equal(a.declarations, 2);
  assert.equal(a.value, 4000);
  assert.equal(a.shares, 200);
  assert.equal(a.price, 20);
  assert.deepEqual([a.dateDebut, a.date], ['2026-12-07', '2026-12-08']);
  assert.equal(merged.length, 2);
});

test('Proche d’un dirigeant (personne physique) : nom non repris, ni page ni lien ; personne morale liée inchangée', () => {
  // Lignes fictives ; forme du nom identique aux déclarations AMF réelles (« Prénom NOM personne liée à … »).
  const base = { source: 'amf', filingDate: '2026-12-09', date: '2026-12-08', direction: 'achat', code: 'AMF', codeLabel: 'Achat sur le marché',
    shares: 10, price: 10, value: 100, currency: 'Euro', flags: [], issuer: { name: 'SOCIETE C', lei: 'LEIC0000000000000001', isin: null } };
  const rows = [
    { ...base, id: 'r1', accession: '2026DD0000011', url: 'https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD0000011/A.pdf',
      owners: [{ cik: 'x', name: 'Prénomfictif DUPONT personne liée à Jean DUPONT', roles: ['Administrateur'] }] },
    { ...base, id: 'r2', accession: '2026DD0000012', url: 'https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD0000012/A.pdf',
      owners: [{ cik: 'y', name: 'HOLDING DUPONT SAS', roles: ['Administrateur'] }] },
  ];
  const { files } = buildPages({ rows, portfolio: { companies: [] }, billionaires: {}, nowIso: '2026-12-10T06:00:00Z' });
  const page = files['societe/societe-c/index.html'];
  assert.match(page, /Personne liée à Jean DUPONT/);
  assert.ok(!Object.values(files).join('').includes('Prénomfictif'));
  assert.deepEqual(Object.keys(files).filter(f => f.startsWith('dirigeant/')), ['dirigeant/holding-dupont-sas/index.html']);
});

test('Journal d’analyse publié : verdicts lus sur les déclarations AMF réelles', { skip: noPdftotext }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-journal-'));
  const portfolioFile = path.join(dir, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  const client = amfClient(['2026DD1165147', '2026DD1164894', '2026DD1164571', '2026DD1165220']);
  await runCollection({ stateDir: dir, nowIso: '2026-12-09T18:00:00Z', client, portfolioFile, env: { INSIDER_MARKET: '0', LETTRE: '0' } });
  const journal = JSON.parse(await readFile(path.join(dir, 'public/journal.json'), 'utf8'));
  const bySoc = Object.fromEntries(journal.entrees.map(e => [e.societe, e]));
  assert.equal(bySoc["L'AIR LIQUIDE"].type, 'vente');
  assert.equal(bySoc["L'AIR LIQUIDE"].montant, 13861444.68);
  assert.equal(bySoc["L'AIR LIQUIDE"].devise, 'EUR');
  assert.equal(bySoc.WENDEL.type, 'ecarte');
  assert.match(bySoc.WENDEL.texte, /Remise d’actions gratuites ou de performance : pas un achat/);
  assert.equal(bySoc['ELIOR GROUP'].type, 'neutre');
  assert.ok(bySoc['ELIOR GROUP'].alertes.some(a => /déclarée 55 jours ouvrés/.test(a)));
  assert.equal(bySoc.NEXANS.type, 'achat');
  assert.equal(journal.passage.nouvellesOperations > 0, true);
  for (const e of journal.entrees) assert.match(e.url, /^https:\/\/bdif\.amf-france\.org\//);
  // Deuxième passage sans nouveauté : rien n'est ajouté ni dupliqué.
  await runCollection({ stateDir: dir, nowIso: '2026-12-09T19:00:00Z', client, portfolioFile, env: { INSIDER_MARKET: '0', LETTRE: '0' } });
  const again = JSON.parse(await readFile(path.join(dir, 'public/journal.json'), 'utf8'));
  assert.equal(again.entrees.length, journal.entrees.length);
  assert.equal(again.passage.nouvellesOperations, 0);
});

// Collecte des dirigeants de bout en bout, hors ligne. Le document servi est le Form 4 réel d'AAR Corp
// (fixtures/sec/soumission-0001127602-25-001055.txt). Sont fictifs et signalés : le nom du document principal
// dans la réponse « submissions », l'index quotidien (en-tête réel, deux lignes composées pour le test)
// et le second dépôt (CIK 1, introuvable).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCollection } from '../lib/pipeline.mjs';
import { extractOwnershipXML } from '../lib/form4.mjs';

const fixture = name => readFileSync(new URL('../fixtures/sec/' + name, import.meta.url), 'utf8');
const submission = fixture('soumission-0001127602-25-001055.txt');
const realHeader = fixture('index-form-20200318-extrait.idx').split('\n').slice(0, 11).join('\n');
const index = realHeader + '\n' +
  '4           AAR CORP                                                      1750        20250110    edgar/data/1750/0001127602-25-001055.txt\n' +
  '4           Garascia Jessica A.                                           1806647     20250110    edgar/data/1806647/0001127602-25-001055.txt\n' +
  '4           Exemple fictif Inc                                            1           20250110    edgar/data/1/0000000001-25-000001.txt\n';

const notFound = () => { throw Object.assign(new Error('HTTP 404'), { code: 'http_404' }); };

function fakeClient(routes) {
  const stats = { requests: 0, bytes: 0 };
  const route = url => {
    stats.requests++;
    for (const [pattern, handler] of routes) if (url.includes(pattern)) return handler(url);
    throw Object.assign(new Error('unexpected ' + url), { code: 'test' });
  };
  return { stats, getJSON: async url => route(url), getText: async url => route(url), seen: stats };
}

test('dirigeants : portefeuille puis index quotidien, dédoublonnage, échec retenté plus tard, vues publiques', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-insiders-'));
  const portfolioFile = path.join(dir, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [
    { id: 'aar', name: 'AAR', legalName: 'AAR CORP', country: 'US', cik: '0000001750', secKey: 'aar', sector: 'Aéronautique', gdeltQuery: 'aar', billionaires: [] },
  ] }));
  const fetched = [];
  const client = fakeClient([
    ['api.gleif.org', () => ({ data: [] })],
    ['CIK0000001750', () => ({ cik: '1750', name: 'AAR CORP', filings: { recent: {
      accessionNumber: ['0001127602-25-001055'], form: ['4'], filingDate: ['2025-01-10'], primaryDocument: ['xslF345X05/form4.xml'] } } })],
    ['/000112760225001055/form4.xml', url => { fetched.push(url); return extractOwnershipXML(submission).xml; }],
    ['form.20250110.idx', () => index],
    ['form.20250109.idx', notFound],
    ['edgar/data/1/0000000001-25-000001.txt', url => { fetched.push(url); return notFound(); }],
    ['edgar/data/1750/0001127602-25-001055.txt', url => { fetched.push(url); return submission; }],
    ['timelinevolraw', () => ({ timeline: [{ data: [] }] })],
    ['artlist', () => ({})],
  ]);
  const env = { SEC_USER_AGENT: 'Test Org test@example.org', INSIDER_MAX_DOCS: '10' };
  const { summary } = await runCollection({ stateDir: dir, nowIso: '2025-01-13T12:00:00Z', client, portfolioFile, env });
  assert.equal(summary.added.insiders, 1);
  assert.equal(fetched.filter(u => u.includes('000112760225001055') || u.includes('0001127602-25-001055')).length, 1, 'même dépôt lu une seule fois (portefeuille puis index)');
  assert.equal(fetched.filter(u => u.includes('0000000001-25-000001')).length, 1, 'échec non retenté dans la même exécution');

  const pub = JSON.parse(await readFile(path.join(dir, 'public/dirigeants.json'), 'utf8'));
  assert.equal(pub.ventes.length, 1);
  assert.equal(pub.achats.length, 0);
  const [v] = pub.ventes;
  assert.deepEqual([v.scope, v.code, v.shares, v.price, v.value, v.date, v.filingDate], ['portefeuille', 'S', 1500, 66.903, 100354.5, '2025-01-10', '2025-01-10']);
  assert.equal(v.owners[0].name, 'Garascia Jessica A.');
  assert.equal(v.url, 'https://www.sec.gov/Archives/edgar/data/1750/000112760225001055/xslF345X05/form4.xml');
  assert.equal(pub.parSociete.aar.length, 1);
  const days = Object.fromEntries(pub.couverture.index.map(d => [d.jour, d]));
  assert.equal(days['2025-01-09'].statut, 'absent');
  assert.deepEqual([days['2025-01-10'].statut, days['2025-01-10'].documents, days['2025-01-10'].restants], ['ok', 2, 1]);

  const md = await readFile(path.join(dir, 'public/bulletin.md'), 'utf8');
  const html = await readFile(path.join(dir, 'public/bulletin.html'), 'utf8');
  const feed = await readFile(path.join(dir, 'public/alertes.xml'), 'utf8');
  assert.match(md, /Garascia Jessica A\. \(Dirigeant : Senior VP, GC, CAO & Secretary\)/);
  assert.match(md, /opération du 10 janv\. 2025, déposée le 10 janv\. 2025/);
  assert.match(html, /CAO &amp; Secretary/);
  assert.match(feed, /<title>Vente [^<]*AAR CORP \(AIR\)/);
  for (const output of [md, html, feed, JSON.stringify(pub)]) assert.ok(!output.includes('—'), 'tiret cadratin interdit');

  // Deuxième passage : l'index déjà lu n'est pas redemandé ; le dépôt en échec est retenté une fois.
  const before = fetched.length;
  const second = await runCollection({ stateDir: dir, nowIso: '2025-01-13T13:00:00Z', client, portfolioFile, env });
  assert.equal(second.summary.added.insiders, 0);
  assert.deepEqual(fetched.slice(before), ['https://www.sec.gov/Archives/edgar/data/1/0000000001-25-000001.txt']);
});

test('dirigeants : rien sans User-Agent SEC, et marché coupé par INSIDER_MARKET=0', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-insiders-'));
  const portfolioFile = path.join(dir, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  const urls = [];
  const client = fakeClient([['', url => { urls.push(url); return notFound(); }]]);
  await runCollection({ stateDir: dir, nowIso: '2025-01-13T12:00:00Z', client, portfolioFile, env: {} });
  await runCollection({ stateDir: dir, nowIso: '2025-01-13T12:00:00Z', client, portfolioFile, env: { SEC_USER_AGENT: 'Test Org test@example.org', INSIDER_MARKET: '0' } });
  assert.deepEqual(urls.filter(u => u.includes('sec.gov')), []);
});

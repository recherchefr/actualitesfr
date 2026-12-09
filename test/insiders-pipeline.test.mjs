// Collecte des dirigeants de bout en bout, hors ligne. Le document servi est le Form 4 réel d'AAR Corp
// (fixtures/sec/soumission-0001127602-25-001055.txt). Sont fictifs et signalés : le nom du document principal
// dans la réponse « submissions », l'index quotidien (en-tête réel, deux lignes composées pour le test)
// et le second dépôt (CIK 1, introuvable).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
// La SEC répond 403 (AccessDenied) pour un index pas encore publié : constaté le 9 déc. 2026.
const forbidden = () => { throw Object.assign(new Error('HTTP 403'), { code: 'http_403' }); };
// Flux composé pour le test, au format du flux réel (fixtures/sec/flux-derniers-depots-20261209.xml) :
// il annonce le dépôt AAR déjà lu par le portefeuille, qui ne doit pas être relu.
const secFeed = `<?xml version="1.0" encoding="ISO-8859-1" ?><feed xmlns="http://www.w3.org/2005/Atom"><title>Latest Filings</title>
<entry><title>4 - AAR CORP (0000001750) (Issuer)</title><link rel="alternate" type="text/html" href="https://www.sec.gov/Archives/edgar/data/1750/000112760225001055/0001127602-25-001055-index.htm"/>
<summary type="html"> &lt;b&gt;Filed:&lt;/b&gt; 2025-01-10 &lt;b&gt;AccNo:&lt;/b&gt; 0001127602-25-001055</summary><updated>2025-01-10T16:07:30-05:00</updated>
<category scheme="https://www.sec.gov/" label="form type" term="4"/><id>urn:tag:sec.gov,2008:accession-number=0001127602-25-001055</id></entry></feed>`;

function fakeClient(routes) {
  const stats = { requests: 0, bytes: 0 };
  const route = url => {
    stats.requests++;
    for (const [pattern, handler] of routes) if (url.includes(pattern)) return handler(url);
    throw Object.assign(new Error('unexpected ' + url), { code: 'test' });
  };
  return { stats, getJSON: async url => route(url), getText: async url => route(url), getBuffer: async url => route(url), seen: stats };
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
    ['getcurrent', () => secFeed],
    ['form.20250110.idx', () => index],
    ['form.2025010', forbidden],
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
  assert.deepEqual(Object.keys(days), ['2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10']);
  assert.equal(days['2025-01-09'].statut, 'absent', 'index non publié (403) : absent, pas une panne');
  const status = JSON.parse(await readFile(path.join(dir, 'public/status.json'), 'utf8'));
  assert.equal(status.sources.sec.errors, 1, 'seule l’erreur du dépôt introuvable compte');
  assert.deepEqual([days['2025-01-10'].statut, days['2025-01-10'].documents, days['2025-01-10'].restants], ['ok', 2, 1]);

  const md = await readFile(path.join(dir, 'public/bulletin.md'), 'utf8');
  const html = await readFile(path.join(dir, 'public/bulletin.html'), 'utf8');
  const feed = await readFile(path.join(dir, 'public/alertes.xml'), 'utf8');
  assert.match(md, /Garascia Jessica A\. \(Dirigeant : Senior VP, GC, CAO & Secretary\)/);
  assert.match(md, /opération du 10 janv\. 2025, déposée le 10 janv\. 2025/);
  assert.match(html, /CAO &amp; Secretary/);
  assert.match(feed, /<title>Vente [^<]*AAR CORP \(AIR\)/);
  for (const output of [md, html, feed, JSON.stringify(pub)]) assert.ok(!output.includes('\u2014'), 'tiret cadratin interdit');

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

test('AMF : liste BDIF et PDF réels, lecture, section France du bulletin, déclarations déjà lues ignorées', { skip: (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return false; } catch { return 'pdftotext absent'; } })() }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-amf-'));
  const portfolioFile = path.join(dir, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  const amfDir = new URL('../fixtures/amf/', import.meta.url);
  const fullList = JSON.parse(readFileSync(new URL('liste-bdif-dd-20261209.json', amfDir), 'utf8'));
  const keep = ['2026DD1165147', '2026DD1165220', '2026DD1164894'];
  const body = { ...fullList, result: fullList.result.filter(i => keep.includes(i.numero)) };
  const pdfs = [];
  const client = fakeClient([
    ['/back/api/v1/informations', () => body],
    ['/back/api/v1/documents/', url => { const n = /(\d{4}DD\d+)\//.exec(url)[1]; pdfs.push(n); return readFileSync(new URL(n + '.pdf', amfDir)); }],
    ['api.gleif.org', () => ({ data: [] })],
  ]);
  const { summary } = await runCollection({ stateDir: dir, nowIso: '2026-12-09T18:00:00Z', client, portfolioFile, env: { INSIDER_MARKET: '0' } });
  assert.equal(summary.sources.amf.status, 'ok');
  assert.equal(summary.added.insiders, 3);
  assert.deepEqual(pdfs.sort(), [...keep].sort());
  const pub = JSON.parse(await readFile(path.join(dir, 'public/dirigeants.json'), 'utf8'));
  assert.deepEqual(pub.france.ventes.map(v => [v.issuer.name, v.value, v.currency]), [["L'AIR LIQUIDE", 13861444.68, 'EUR']]);
  assert.deepEqual(pub.france.achats.map(v => v.issuer.name), ['NEXANS']);
  assert.deepEqual(pub.france.remises.map(v => v.owners[0].name), ['Laurent MIGNON']);
  assert.equal(pub.ventes.length, 0, 'aucun mélange avec les États-Unis');
  const md = await readFile(path.join(dir, 'public/bulletin.md'), 'utf8');
  assert.match(md, /Qui achète, qui vend \(dirigeants en France, AMF/);
  assert.match(md, /13\s861\s445\s€\*\* · L'AIR LIQUIDE · BENOIT POTIER/);
  assert.ok(!md.includes('\u2014'));
  const before = pdfs.length;
  await runCollection({ stateDir: dir, nowIso: '2026-12-09T19:00:00Z', client, portfolioFile, env: { INSIDER_MARKET: '0' } });
  assert.equal(pdfs.length, before, 'déclarations déjà lues non retéléchargées');
});

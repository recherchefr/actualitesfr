// Tests hors ligne : données synthétiques (domaines example.org), aucune requête réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createClient, parseLenientJSON, SourceError } from '../lib/net.mjs';
import { gdeltArticles, gdeltDate, gdeltVolume, gleifCandidates, secFilings, formCategory } from '../lib/parse.mjs';
import { containsKey, normName, resolveLEI, slugify } from '../lib/identity.mjs';
import { coverageSignal, filingTitle } from '../lib/signals.mjs';
import { emptyState, mergeRecords, pruneState, RETENTION } from '../lib/store.mjs';
import { atomFeed, bulletinHTML, bulletinMarkdown, buildView } from '../lib/render.mjs';
import { xAllowance, xConfig, xPosts, xSearchURL } from '../lib/x.mjs';
import { runCollection, validSecUserAgent } from '../lib/pipeline.mjs';

const NOW = '2026-12-07T12:00:00Z';
const HOUR = 3_600_000;

const response = (body, { status = 200, headers = {} } = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

test('client HTTP : liste blanche, taille maximale, JSON réparé, 429 puis abandon', async () => {
  const calls = [];
  const client = createClient({
    maxBytes: 100,
    retries: 1,
    sleep: async () => {},
    fetchImpl: async url => {
      calls.push(String(url));
      if (String(url).includes('big')) return response('x'.repeat(500));
      if (String(url).includes('limit')) return response('slow down', { status: 429 });
      return response('{"a":"b\\q"}');
    },
  });
  await assert.rejects(client.getJSON('https://evil.example.org/x'), e => e instanceof SourceError && e.code === 'host_not_allowed');
  await assert.rejects(client.getJSON('http://api.gleif.org/x'), e => e.code === 'host_not_allowed');
  await assert.rejects(client.getJSON('https://api.gleif.org/big'), e => e.code === 'too_large');
  assert.deepEqual(await client.getJSON('https://api.gleif.org/ok'), { a: 'b\\q' });
  await assert.rejects(client.getJSON('https://api.gleif.org/limit'), e => e.code === 'http_429');
  assert.equal(calls.filter(u => u.includes('limit')).length, 2);
  assert.deepEqual(parseLenientJSON('{"t":"a\u0001b"}'), { t: 'a b' });
});

test('GDELT : dates, résultat vide, dédoublonnage, volume', () => {
  assert.equal(gdeltDate('20261207T121500Z'), '2026-12-07T12:15:00Z');
  assert.equal(gdeltDate('n/a'), null);
  assert.deepEqual(gdeltArticles({}), []);
  assert.throws(() => gdeltArticles({ articles: 'x' }));
  const rows = gdeltArticles({ articles: [
    { url: 'https://news.example.org/a', title: '  Titre  A ', seendate: '20261207T100000Z', language: 'French', sourcecountry: 'France' },
    { url: 'https://news.example.org/a', title: 'doublon' },
    { url: 'http://news.example.org/b', title: 'non https' },
  ] }, { companyId: 'tesla' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Titre A');
  assert.equal(rows[0].status, 'media_link_unverified');
  assert.deepEqual(rows[0].companies, ['tesla']);
  assert.deepEqual(gdeltVolume({ timeline: [{ data: [{ date: '20261201T000000Z', value: 3 }, { date: 'x', value: 1 }] }] }), [{ date: '2026-12-01T00:00:00Z', value: 3 }]);
});

test('SEC : catégories, rubriques 8-K, refus des chemins suspects et des identités discordantes', () => {
  const body = { cik: 1318605, name: 'Tesla, Inc.', filings: { recent: {
    accessionNumber: ['0001318605-26-000010', '0001318605-26-000011', '0001318605-26-000012'],
    form: ['8-K', '4', '10-Q'],
    filingDate: ['2026-12-05', '2026-12-04', '2026-10-23'],
    primaryDocument: ['tsla-8k.htm', '../etc/passwd', 'tsla-10q.htm'],
    acceptanceDateTime: ['2026-12-05T16:05:00.000Z', '', '2026-10-23T20:10:00.000Z'],
    items: ['5.02,9.01', '', ''],
  } } };
  const rows = secFilings(body, '0001318605');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].category, 'evenement');
  assert.deepEqual(rows[0].items, ['5.02', '9.01']);
  assert.match(filingTitle(rows[0]), /Départ ou nomination de dirigeants/);
  assert.equal(rows[0].url, 'https://www.sec.gov/Archives/edgar/data/1318605/000131860526000010/tsla-8k.htm');
  assert.throws(() => secFilings(body, '0000000001'));
  assert.equal(formCategory('SC 13G/A'), 'participation');
  assert.equal(formCategory('4'), 'initie');
});

test('GLEIF : correspondance exacte, autres noms, ambiguïté, non résolu', () => {
  const record = (id, name, country, status = 'ISSUED', other = []) => ({ id, attributes: {
    entity: { legalName: { name }, legalAddress: { country }, jurisdiction: country, status: 'ACTIVE', otherNames: other.map(n => ({ name: n })) },
    registration: { status },
  } });
  const candidates = gleifCandidates({ data: [
    record('AAAAAAAAAAAAAAAAA152', 'TESLA, INC.', 'US'),
    record('AAAAAAAAAAAAAAAAA249', 'Tesla Energy Operations, Inc.', 'US'),
    record('AAAAAAAAAAAAAAAAA346', 'ソフトバンクグループ株式会社', 'JP', 'ISSUED', ['SoftBank Group Corp.']),
    record('bad', 'Ignored', 'US'),
  ] });
  assert.equal(candidates.length, 3);
  assert.equal(resolveLEI(candidates, { legalName: 'Tesla, Inc.', country: 'US' }).record.lei, 'AAAAAAAAAAAAAAAAA152');
  assert.equal(resolveLEI(candidates, { legalName: 'SoftBank Group Corp.', country: 'JP' }).record.lei, 'AAAAAAAAAAAAAAAAA346');
  assert.equal(resolveLEI(candidates, { legalName: 'Tesla, Inc.', country: 'FR' }).status, 'unresolved');
  const twins = gleifCandidates({ data: [record('BBBBBBBBBBBBBBBBB138', 'Twin SA', 'FR'), record('BBBBBBBBBBBBBBBBB235', 'Twin S.A.', 'FR')] });
  assert.equal(resolveLEI(twins, { legalName: 'Twin', country: 'FR' }).status, 'ambiguous');
  const lapsed = gleifCandidates({ data: [record('CCCCCCCCCCCCCCCCC124', 'Solo Inc', 'US'), record('CCCCCCCCCCCCCCCCC221', 'Solo Inc.', 'US', 'LAPSED')] });
  assert.equal(resolveLEI(lapsed, { legalName: 'Solo, Inc.', country: 'US' }).record.lei, 'CCCCCCCCCCCCCCCCC124');
  assert.equal(normName("L'Oréal S.A."), 'l oreal');
  assert.ok(containsKey('amazon', 'AMAZON COM INC'));
  assert.ok(!containsKey('meta platforms', 'Metaverse Holdings'));
  assert.equal(slugify('Francoise Bettencourt Meyers & family'), 'francoise-bettencourt-meyers');
});

test('signal de couverture : pic, stable, historique insuffisant', () => {
  const now = Date.parse(NOW);
  const series = (recent, before) => Array.from({ length: 7 * 24 }, (_, h) => ({
    date: new Date(now - h * HOUR).toISOString(), value: h < 24 ? recent : before,
  }));
  assert.equal(coverageSignal(series(10, 2), now).signal, 'pic');
  assert.equal(coverageSignal(series(2, 2), now).signal, 'stable');
  assert.equal(coverageSignal(series(2, 2).slice(0, 30), now).signal, 'historique_insuffisant');
  assert.equal(coverageSignal([], now).signal, 'indisponible');
});

test('état : dédoublonnage, plafond par entreprise, rétention', () => {
  const state = emptyState();
  const row = i => ({ id: 'm' + i, companies: ['acme'], seenAt: new Date(Date.parse(NOW) - i * 60_000).toISOString() });
  assert.deepEqual(mergeRecords(state.media, [row(1), row(2)], NOW), ['m1', 'm2']);
  assert.deepEqual(mergeRecords(state.media, [row(1)], NOW), []);
  for (let i = 3; i < RETENTION.mediaPerCompany + 20; i++) mergeRecords(state.media, [row(i)], NOW);
  state.media.old = { id: 'old', companies: ['other'], seenAt: '2026-11-01T00:00:00Z' };
  state.filings.old = { id: 'old', filingDate: '2024-01-01' };
  pruneState(state, Date.parse(NOW));
  assert.equal(Object.keys(state.media).length, RETENTION.mediaPerCompany);
  assert.ok(state.media.m1 && !state.media.old && !state.filings.old);
});

test('X : désactivé par défaut, budget plafonné, analyse des publications', () => {
  assert.equal(xConfig({}).enabled, false);
  assert.equal(xConfig({ X_BEARER_TOKEN: 't' }).enabled, false);
  const cfg = xConfig({ X_BEARER_TOKEN: 't', X_MONTHLY_BUDGET_USD: '1', X_MAX_POSTS_PER_RUN: '500' });
  assert.equal(cfg.maxPostsPerRun, 100);
  assert.equal(xAllowance(cfg, { estimatedSpendUsd: 0 }), 100);
  assert.equal(xAllowance(cfg, { estimatedSpendUsd: 0.96 }), 8);
  assert.equal(xAllowance(cfg, { estimatedSpendUsd: 2 }), 0);
  assert.match(xSearchURL('Tesla', 10), /-is%3Aretweet/);
  const posts = xPosts({ data: [{ id: '123', text: 'hello', author_id: 'u1', created_at: NOW }, { id: '124', author_id: 'u2' }],
    includes: { users: [{ id: 'u1', username: 'example_user', name: 'Example' }] } }, { companyId: 'tesla' });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, 'https://x.com/example_user/status/123');
});

function fakeClient(routes) {
  const stats = { requests: 0, bytes: 0 };
  return {
    stats,
    async getJSON(url) {
      stats.requests++;
      for (const [pattern, handler] of routes) if (url.includes(pattern)) return handler(url);
      throw Object.assign(new Error('unexpected ' + url), { code: 'test' });
    },
    async getText(url) {
      stats.requests++;
      for (const [pattern, handler] of routes) if (url.includes(pattern)) return handler(url);
      throw Object.assign(new Error('unexpected ' + url), { code: 'test' });
    },
  };
}

async function tempPortfolio(dir) {
  const file = path.join(dir, 'portfolio.json');
  await writeFile(file, JSON.stringify({ version: 1, companies: [
    { id: 'tesla', name: 'Tesla', legalName: 'Tesla, Inc.', country: 'US', cik: '0001318605', secKey: 'tesla', sector: 'Auto', gdeltQuery: 'tesla', billionaires: ['Elon Musk', 'Personne Inconnue'] },
    { id: 'acme', name: 'Acme <script>', legalName: 'Acme SA', country: 'FR', cik: '0000000042', secKey: 'acme', sector: 'Test', gdeltQuery: 'acme', billionaires: [] },
  ] }));
  return file;
}

const now = Date.parse(NOW);
const timeline = { timeline: [{ data: Array.from({ length: 7 * 24 }, (_, h) => ({
  date: new Date(now - h * HOUR).toISOString().replace(/[-:]/g, '').replace('.000', ''), value: h < 24 ? 9 : 2,
})) }] };

test('collecte de bout en bout : vues publiques, identités, échappement, pas de tiret cadratin', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-'));
  const portfolioFile = await tempPortfolio(dir);
  const client = fakeClient([
    ['api.gleif.org', url => ({ data: url.includes('Tesla') ? [{ id: 'AAAAAAAAAAAAAAAAA152', attributes: {
      entity: { legalName: { name: 'TESLA, INC.' }, legalAddress: { country: 'US' }, status: 'ACTIVE' }, registration: { status: 'ISSUED' } } }] : [] })],
    ['CIK0001318605', () => ({ cik: '1318605', name: 'Tesla, Inc.', tickers: ['TSLA'], filings: { recent: {
      accessionNumber: ['0001318605-26-000010'], form: ['8-K'], filingDate: ['2026-12-05'], primaryDocument: ['a.htm'],
      acceptanceDateTime: ['2026-12-05T16:05:00.000Z'], items: ['5.02'] } } })],
    ['CIK0000000042', () => ({ cik: '42', name: 'Other Company Inc', filings: { recent: { accessionNumber: [], form: [], filingDate: [], primaryDocument: [] } } })],
    ['timelinevolraw', () => timeline],
    ['artlist', url => ({ articles: [{ url: 'https://news.example.org/' + (url.includes('tesla') ? 't' : 'a'),
      title: url.includes('acme') ? '<img src=x onerror=alert(1)> Acme' : 'Tesla news', seendate: '20261207T110000Z' }] })],
  ]);
  const { summary, anyOk } = await runCollection({
    stateDir: dir, nowIso: NOW, client, portfolioFile,
    env: { SEC_USER_AGENT: 'Test Org test@example.org', INSIDER_MARKET: '0' },
  });
  assert.ok(anyOk);
  assert.equal(summary.sources.x.status, 'desactive');
  assert.equal(summary.added.filings, 1);
  const view = JSON.parse(await readFile(path.join(dir, 'public/latest.json'), 'utf8'));
  const tesla = view.companies.find(c => c.id === 'tesla');
  const acme = view.companies.find(c => c.id === 'acme');
  assert.equal(tesla.identity.lei.status, 'verified');
  assert.equal(tesla.identity.sec.status, 'verified');
  assert.equal(tesla.billionaires.length, 1);
  assert.equal(tesla.billionaires[0].url, 'https://actualites.fr/milliardaires/elon-musk/');
  assert.equal(tesla.coverage.signal, 'pic');
  assert.equal(acme.identity.sec.status, 'discordance');
  assert.equal(acme.filings.length, 0);
  const html = await readFile(path.join(dir, 'public/bulletin.html'), 'utf8');
  assert.ok(!html.includes('<img src=x') && html.includes('&lt;img src=x'));
  assert.ok(!html.includes('<script>'));
  const feed = await readFile(path.join(dir, 'public/alertes.xml'), 'utf8');
  assert.match(feed, /Départ ou nomination de dirigeants ou administrateurs \(5\.02\)/);
  const md = await readFile(path.join(dir, 'public/bulletin.md'), 'utf8');
  for (const output of [html, feed, md, JSON.stringify(view)]) assert.ok(!output.includes('\u2014'), 'tiret cadratin interdit');

  // Deuxième passage : rien de nouveau, identité GLEIF non redemandée (cache hebdomadaire).
  const before = client.stats.requests;
  const second = await runCollection({ stateDir: dir, nowIso: '2026-12-07T13:00:00Z', client, portfolioFile, env: { SEC_USER_AGENT: 'Test Org test@example.org', INSIDER_MARKET: '0' } });
  assert.equal(second.summary.added.filings, 0);
  assert.equal(second.summary.sources.gleif.ok, 0);
  assert.ok(client.stats.requests - before < 10);
});

test('échec total : vues précédentes conservées, statut signalé ; SEC désactivée sans contact', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-'));
  const portfolioFile = await tempPortfolio(dir);
  let calls = 0;
  const failing = { stats: { requests: 0 }, async getJSON() { calls++; throw Object.assign(new Error('HTTP 429'), { code: 'http_429' }); } };
  const { anyOk, summary } = await runCollection({ stateDir: dir, nowIso: NOW, client: failing, portfolioFile, env: {} });
  assert.equal(anyOk, false);
  assert.equal(summary.sources.sec.status, 'desactive');
  assert.equal(calls, 3, 'GDELT, GLEIF et liste AMF, puis coupe-circuits');
  await assert.rejects(access(path.join(dir, 'public/latest.json')));
  const status = JSON.parse(await readFile(path.join(dir, 'public/status.json'), 'utf8'));
  assert.equal(status.ok, false);
  assert.equal(status.sources.gdelt.status, 'erreur');
  assert.equal(status.sources.amf.status, 'erreur');
  assert.ok(!validSecUserAgent('Sans contact'));
  assert.ok(validSecUserAgent('Actualites.fr Intelligence contact@example.org'));
});

test('rendu : vue minimale sans données', () => {
  const view = buildView({ state: emptyState(), portfolio: { companies: [] }, billionaires: {}, sources: [], nowIso: NOW, run: {} });
  assert.match(bulletinMarkdown(view), /Aucun document collecté/);
  assert.match(bulletinHTML(view), /Aucun document collecté/);
  assert.match(atomFeed(view, { selfUrl: 'https://example.org/f', siteUrl: 'https://example.org/' }), /<feed/);
});

test('GDELT : budget d’appels par exécution, sociétés les moins fraîches d’abord, pause après un 429', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'intel-'));
  const file = path.join(dir, 'portfolio.json');
  // Portefeuille fictif de 5 sociétés sans CIK (logique de budget seule).
  await writeFile(file, JSON.stringify({ version: 1, companies: ['a', 'b', 'c', 'd', 'e'].map(id => (
    { id, name: id.toUpperCase(), legalName: id.toUpperCase() + ' SA', country: 'FR', sector: 'Test', gdeltQuery: 'q' + id, billionaires: [] })) }));
  const asked = [];
  let limited = false;
  const client = fakeClient([
    ['api.gleif.org', () => ({ data: [] })],
    ['bdif.amf-france.org', () => ({ hits: [] })],
    ['api.gdeltproject.org', url => {
      const q = new URL(url).searchParams;
      asked.push(q.get('mode') + ':' + q.get('query'));
      if (limited) throw Object.assign(new Error('HTTP 429'), { code: 'http_429' });
      return q.get('mode') === 'artlist' ? { articles: [] } : timeline;
    }],
  ]);
  const env = { GDELT_MAX_CALLS: '4', AMF: '0' };
  await runCollection({ stateDir: dir, nowIso: NOW, client, portfolioFile: file, env });
  assert.deepEqual(asked, ['artlist:qa', 'timelinevolraw:qa', 'artlist:qb', 'timelinevolraw:qb']);

  // Deuxième passage une heure plus tard : les sociétés jamais servies passent d'abord, volume non redemandé avant 6 h.
  asked.length = 0;
  await runCollection({ stateDir: dir, nowIso: new Date(now + HOUR).toISOString(), client, portfolioFile: file, env });
  assert.deepEqual(asked, ['artlist:qc', 'timelinevolraw:qc', 'artlist:qd', 'timelinevolraw:qd']);

  // 429 : coupe-circuit immédiat, pause de 3 h, aucun appel pendant la pause, statut « pause » publié.
  asked.length = 0;
  limited = true;
  const third = await runCollection({ stateDir: dir, nowIso: new Date(now + 2 * HOUR).toISOString(), client, portfolioFile: file, env });
  assert.deepEqual(asked, ['artlist:qe']);
  assert.equal(third.summary.sources.gdelt.status, 'erreur');
  assert.equal(third.summary.sources.gdelt.pausedUntil, new Date(now + 5 * HOUR).toISOString());
  asked.length = 0;
  limited = false;
  const fourth = await runCollection({ stateDir: dir, nowIso: new Date(now + 3 * HOUR).toISOString(), client, portfolioFile: file, env });
  assert.deepEqual(asked, []);
  assert.equal(fourth.summary.sources.gdelt.status, 'pause');
  const status = JSON.parse(await readFile(path.join(dir, 'public/status.json'), 'utf8'));
  assert.equal(status.sources.gdelt.status, 'pause');
  assert.match(status.sources.gdelt.lastError, /429/);
  // Pause écoulée : la collecte reprend, en commençant par la société en échec.
  asked.length = 0;
  await runCollection({ stateDir: dir, nowIso: new Date(now + 6 * HOUR).toISOString(), client, portfolioFile: file, env });
  assert.equal(asked[0], 'artlist:qe');
});

// Élus américains, Sénat : page d'accord, liste et rapports PTR réels du site eFD (fixtures/senat, 9 déc. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agreementToken, amountRange, CookieJar, parsePTRHtml, parseReportList, reportURL, senatorName, senatRows } from '../lib/senat.mjs';
import { ALLOWED_HOSTS, createClient } from '../lib/net.mjs';

const dir = new URL('../fixtures/senat/', import.meta.url);
const read = name => readFileSync(new URL(name, dir), 'utf8');
const TUBERVILLE = '66d86a8b-53af-49e8-b99d-95da7b3bdbe6';
const MCCORMICK = '2c6aa6e3-1d8d-4ac5-a68a-f9b181eec9f1';
const BOOZMAN = '94c5f7b9-cdbc-40b4-aeba-de920da58588';
const ARMSTRONG = '6aa5ccb2-ff27-491a-9314-778b9ab37964';
const BLUMENTHAL = '9d3510cc-b11b-4777-a8a8-f0a58e886290';

test('Accord du Sénat : jeton du formulaire, adresses des rapports, hôte autorisé', () => {
  assert.equal(agreementToken(read('accord-20261209.html')).length, 64);
  assert.throws(() => agreementToken('<form></form>'), /formulaire d’accord/);
  assert.equal(reportURL('ptr', TUBERVILLE), `https://efdsearch.senate.gov/search/view/ptr/${TUBERVILLE}/`);
  assert.throws(() => reportURL('ptr', '../../x'));
  assert.throws(() => reportURL('annual', TUBERVILLE));
  assert.ok(ALLOWED_HOSTS.has('efdsearch.senate.gov'));
  const jar = new CookieJar();
  jar.store(['csrftoken=abc; Path=/; Secure', 'sessionid=xyz; HttpOnly']);
  assert.equal(jar.header(), 'csrftoken=abc; sessionid=xyz');
});

test('Liste réelle des PTR reçus depuis le 10 octobre 2026 : 17 rapports électroniques', () => {
  const { total, reports } = parseReportList(read('liste-ptr-20261209.json'));
  assert.equal(total, 17);
  assert.equal(reports.length, 17);
  assert.deepEqual(reports[0], { id: TUBERVILLE, kind: 'ptr', title: 'Periodic Transaction Report for 12/07/2026', first: 'Thomas H', last: 'Tuberville', filer: 'Tuberville, Tommy (Senator)', receivedDate: '2026-12-07', amendment: false });
  assert.ok(reports.every(r => r.kind === 'ptr'));
});

test('PTR réels : symbole dans le nom ou dans la colonne, porteur, fourchettes, nom d’usage', () => {
  const tub = parsePTRHtml(read(`ptr-${TUBERVILLE}.html`));
  assert.equal(tub.filedDate, '2026-12-07');
  assert.deepEqual(tub.transactions.map(t => [t.date, t.owner, t.ticker, t.typeRaw, t.min, t.max]), [
    ['2026-11-30', 'Self', 'AAPL', 'Sale (Partial)', 50001, 100000],
    ['2026-11-30', 'Self', 'GOOGL', 'Sale (Partial)', 15001, 50000],
    ['2026-11-30', 'Joint', 'ORCL', 'Sale (Partial)', 1001, 15000],
  ]);
  assert.equal(senatorName(tub.filer), 'Tommy Tuberville');
  const rows = senatRows(tub, { id: TUBERVILLE, url: reportURL('ptr', TUBERVILLE), receivedDate: '2026-12-07' });
  assert.deepEqual(rows.map(r => [r.id, r.member.name, r.member.chambre, r.ownerLabel, r.typeLabel, r.direction, r.asset, r.delaiJours, r.tardive]), [
    [`senate:${TUBERVILLE}:3`, 'Tommy Tuberville', 'Sénat', 'l’élu', 'Vente partielle', 'vente', 'Apple Inc. - Common Stock', 7, false],
    [`senate:${TUBERVILLE}:2`, 'Tommy Tuberville', 'Sénat', 'l’élu', 'Vente partielle', 'vente', 'Alphabet Inc. - Class A Common Stock', 7, false],
    [`senate:${TUBERVILLE}:1`, 'Tommy Tuberville', 'Sénat', 'détention commune', 'Vente partielle', 'vente', 'Oracle Corporation Common Stock', 7, false],
  ]);

  const mcc = parsePTRHtml(read(`ptr-${MCCORMICK}.html`));
  assert.equal(mcc.transactions.length, 9);
  assert.equal(mcc.transactions[0].asset, 'PENNSYLVANIA ST GO Rate/Coupon: 5% Matures: 2031-09-01');
  assert.equal(parsePTRHtml(read(`ptr-${BLUMENTHAL}.html`)).transactions[0].asset, 'MH Built to Last LLC');
  assert.equal(mcc.transactions[0].ticker, null);
  const mccRows = senatRows(mcc, { id: MCCORMICK, url: reportURL('ptr', MCCORMICK), receivedDate: '2026-12-02' });
  assert.equal(mccRows[0].assetLabel, 'obligations municipales');
  assert.equal(mccRows[0].ownerLabel, 'conjoint');
  assert.ok(mccRows.some(r => r.typeLabel === 'Vente totale'));

  const boo = parsePTRHtml(read(`ptr-${BOOZMAN}.html`));
  assert.equal(boo.transactions[0].ticker, 'CSCO');
  const arm = senatRows(parsePTRHtml(read(`ptr-${ARMSTRONG}.html`)), { id: ARMSTRONG, url: reportURL('ptr', ARMSTRONG), receivedDate: '2026-10-22' });
  assert.deepEqual([arm[0].ticker, arm[0].assetLabel, arm[0].typeLabel, arm[0].delaiJours], ['WMB', 'options', 'Vente totale', 44]);

  // « Other » : nom principal seul, sans la société ni le commentaire (noms de structures familiales non repris).
  const blu = parsePTRHtml(read(`ptr-${BLUMENTHAL}.html`));
  assert.equal(blu.transactions.length, 33);
  assert.equal(blu.transactions[0].asset, 'MH Built to Last LLC');
  assert.ok(!JSON.stringify(senatRows(blu, { id: BLUMENTHAL, url: reportURL('ptr', BLUMENTHAL) })).includes('Malkin'));
  assert.deepEqual(amountRange('Over $50,000,000'), { min: 50000000, max: null, plus: true, text: 'Over $50,000,000' });
});

test('Client HTTP : requête avec corps et cookies, redirection acceptée seulement sur demande', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push([String(url), opts.method, opts.redirect]);
    return new Response('ok', { status: 302, headers: { location: '/search/', 'set-cookie': 'sessionid=s1; HttpOnly' } });
  };
  const client = createClient({ fetchImpl, sleep: async () => {} });
  const res = await client.send('https://efdsearch.senate.gov/search/home/', { method: 'POST', body: 'a=1', allowRedirect: true });
  assert.equal(res.status, 302);
  assert.equal(res.location, '/search/');
  assert.deepEqual(res.cookies, ['sessionid=s1; HttpOnly']);
  assert.deepEqual(calls[0], ['https://efdsearch.senate.gov/search/home/', 'POST', 'manual']);
  await assert.rejects(client.send('https://efdsearch.senate.gov/search/home/'), /HTTP 302/);
  await assert.rejects(client.send('https://example.com/'), /host not allowed/);
  await assert.rejects(client.send('https://efdsearch.senate.gov/', { method: 'DELETE' }), /method not allowed/);
});

test('Collecte : accord, liste, rapports non lus, budget, vue publique avec la Chambre et le Sénat', async () => {
  const { mkdtemp, writeFile, readFile } = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const { runCollection } = await import('../lib/pipeline.mjs');
  const dirState = await mkdtemp(path.join(os.tmpdir(), 'intel-senat-'));
  const portfolioFile = path.join(dirState, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  // Ligne papier ajoutée à la liste réelle pour tester la logique de signalement : rapport fictif, jamais publié ailleurs.
  const known = new Set([TUBERVILLE, MCCORMICK, BOOZMAN, ARMSTRONG, BLUMENTHAL]);
  const list = JSON.parse(read('liste-ptr-20261209.json'));
  list.data = list.data.filter(row => [...known].some(id => row[3].includes(id)));
  list.data.push(['Test', 'Papier', 'Papier, Test (Senator)', '<a href="/search/view/paper/00000000-0000-4000-8000-000000000001/" target="_blank">Periodic Transaction Report (fictif, test)</a>', '12/01/2026']);
  list.recordsTotal = list.data.length;
  const asked = [];
  const body = s => ({ status: 200, location: null, cookies: [], body: Buffer.from(s) });
  const client = {
    stats: { requests: 0 },
    getJSON: async url => { if (url.includes('bdif')) return { result: [] }; throw Object.assign(new Error('unexpected ' + url), { code: 'test' }); },
    getText: async url => { throw Object.assign(new Error('unexpected ' + url), { code: 'test' }); },
    getBuffer: async url => { throw Object.assign(new Error('unexpected ' + url), { code: 'test' }); },
    send: async (url, opts = {}) => {
      asked.push([opts.method || 'GET', url]);
      if (url.endsWith('/search/home/') && opts.method === 'POST') {
        assert.match(opts.body, /prohibition_agreement=1/);
        return { status: 302, location: '/search/', cookies: ['sessionid=s1; HttpOnly', 'csrftoken=c1; Path=/'], body: Buffer.alloc(0) };
      }
      if (url.endsWith('/search/home/')) return { ...body(read('accord-20261209.html')), cookies: ['csrftoken=c0; Path=/'] };
      if (url.endsWith('/search/report/data/')) {
        assert.match(opts.body, /report_types=%5B11%5D/);
        assert.equal(opts.headers['X-CSRFToken'], 'c1');
        return body(JSON.stringify(list));
      }
      const id = /\/view\/ptr\/([0-9a-f-]+)\/$/.exec(url)?.[1];
      if (known.has(id)) return body(read(`ptr-${id}.html`));
      throw Object.assign(new Error('HTTP 404'), { code: 'http_404' });
    },
  };
  const env = { CONGRES: '0', SENAT_MAX_DOCS: '3', INSIDER_MARKET: '0', LETTRE: '0' };
  await runCollection({ stateDir: dirState, nowIso: '2026-12-09T22:00:00Z', client, portfolioFile, env });
  assert.equal(asked.filter(([, u]) => u.includes('/view/ptr/')).length, 3, 'budget par exécution');
  const view = JSON.parse(await readFile(path.join(dirState, 'public/congres.json'), 'utf8'));
  assert.match(view.chambre, /Sénat/);
  assert.ok(view.transactions.some(t => t.member.name === 'Tommy Tuberville' && t.member.chambre === 'Sénat'));
  assert.ok(view.illisibles.some(d => d.chambre === 'Sénat' && d.url.includes('/search/view/paper/')));
  for (const t of view.transactions) assert.match(t.url, /^https:\/\/efdsearch\.senate\.gov\/search\/view\/ptr\/[0-9a-f-]{36}\/$/);
  // Rapports déjà lus jamais redemandés ; les suivants dans la limite du budget.
  const before = asked.filter(([, u]) => u.includes('/view/ptr/')).map(([, u]) => u);
  asked.length = 0;
  await runCollection({ stateDir: dirState, nowIso: '2026-12-09T23:00:00Z', client, portfolioFile, env });
  const again = asked.filter(([, u]) => u.includes('/view/ptr/')).map(([, u]) => u);
  assert.ok(!again.some(u => before.includes(u)));
  assert.equal(again.length, 2);
  const final = JSON.parse(await readFile(path.join(dirState, 'public/congres.json'), 'utf8'));
  assert.equal(final.rapportsLus, 5);
  assert.equal(final.operations, 3 + 9 + 10 + 1 + 33);
});

// Élus américains : index annuel et PTR réels de la Chambre des représentants (fixtures/house, 9 déc. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { congresRows, indexZipURL, parseIndexXML, parsePTRText, ptrURL } from '../lib/congres.mjs';
import { zipEntries, zipEntry } from '../lib/zip.mjs';
import { pdfToText } from '../lib/pdf.mjs';
import { ALLOWED_HOSTS } from '../lib/net.mjs';

const dir = new URL('../fixtures/house/', import.meta.url);
const noPdftotext = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return false; } catch { return 'pdftotext absent'; } })();
const ptr = async id => parsePTRText(await pdfToText(readFileSync(new URL(`ptr-${id}.pdf`, dir)), { layout: true }));

test('Archive ZIP de l’index annuel : entrées, décompression, refus des archives invalides', () => {
  const buf = readFileSync(new URL('2026FD-20261209.zip', dir));
  assert.deepEqual(zipEntries(buf).map(e => e.name), ['2026FD.txt', '2026FD.xml']);
  assert.equal(zipEntry(buf, '2026FD.xml').length, 511944);
  assert.throws(() => zipEntry(buf, 'absent.xml'), /entrée absente/);
  assert.throws(() => zipEntries(Buffer.from('pas une archive zip, simplement du texte')), /ZIP invalide/);
});

test('Index 2026 : 497 rapports de transactions (PTR), dates converties', () => {
  const items = parseIndexXML(zipEntry(readFileSync(new URL('2026FD-20261209.zip', dir)), '2026FD.xml').toString('utf8'));
  assert.equal(items.length, 497);
  assert.deepEqual(items.find(i => i.docId === '20037987'), {
    docId: '20037987', type: 'P', year: '2026', filingDate: '2026-12-07', prefix: 'Hon.', first: 'Carol Devine', last: 'Miller', suffix: null, stateDst: 'WV01',
  });
  assert.equal(indexZipURL(2026), 'https://disclosures-clerk.house.gov/public_disc/financial-pdfs/2026FD.zip');
  assert.equal(ptrURL('2026', '20037987'), 'https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20037987.pdf');
  assert.throws(() => ptrURL('2026', '../x'));
  assert.ok(ALLOWED_HOSTS.has('disclosures-clerk.house.gov'));
});

test('PTR réels : opérations, conjoint, montants sur deux lignes, actif sur deux lignes', { skip: noPdftotext }, async () => {
  const miller = await ptr('20037987');
  assert.equal(miller.name, 'Hon. Carol Devine Miller');
  assert.equal(miller.stateDst, 'WV01');
  assert.equal(miller.signedDate, '2026-12-07');
  assert.deepEqual(miller.transactions.map(t => [t.owner, t.ticker, t.type, t.date, t.min, t.max]), [
    ['SP', 'CVX', 'S (partial)', '2026-11-02', 15001, 50000],
    ['SP', 'EOG', 'S (partial)', '2026-11-02', 1001, 15000],
    ['SP', 'SPGI', 'P', '2026-11-02', 15001, 50000],
  ]);
  const liccardo = await ptr('20037958');
  assert.deepEqual(liccardo.transactions.map(t => [t.owner, t.asset, t.assetType, t.type, t.min, t.max]), [
    [null, 'Federal Home Loan Bank bonds [GS]', 'GS', 'P', 15001, 50000],
  ]);
  const kelly = await ptr('20037961');
  assert.deepEqual(kelly.transactions.map(t => [t.asset, t.type, t.min, t.max]), [
    ['Massachusetts St Ser Go 5% due 12/1/33 [GS]', 'P', 50001, 100000],
    ["McDonald's Corporation Common Stock (MCD) [ST]", 'S', 1001, 15000],
  ]);
  const steube = await ptr('20035057');
  assert.equal(steube.transactions[0].asset, 'Pinnacle Financial Partners, Inc. - Common Stock (PNFP) [ST]');
  // Aucun nom de compte ou de proche (lignes « S O : … ») n'entre dans l'actif.
  assert.ok(kelly.transactions.every(t => !/Trust|ICA/.test(t.asset)));
});

test('Lignes publiées : sens, porteur, délai légal de 45 jours', { skip: noPdftotext }, async () => {
  const rows = congresRows(await ptr('20035057'), { docId: '20035057', year: '2026', filingDate: '2026-12-04', url: ptrURL(2026, '20035057') });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].member.name, 'Greg Steube');
  assert.equal(rows[0].ownerLabel, 'conjoint');
  assert.equal(rows[0].direction, 'vente');
  assert.equal(rows[0].asset, 'Pinnacle Financial Partners, Inc. - Common Stock (PNFP)');
  assert.equal(rows[0].delaiJours, 36);
  assert.equal(rows[0].tardive, false);
  const late = congresRows({ ...(await ptr('20037958')) }, { docId: '20037958', year: '2026', filingDate: '2027-01-20', url: ptrURL(2026, '20037958') });
  assert.equal(late[0].tardive, true, 'date de dépôt fictive au-delà de 45 jours : logique seule');
  assert.equal(late[0].ownerLabel, 'l’élu');
});

test('Collecte : index annuel puis PTR récents, vue publique congres.json', { skip: noPdftotext }, async () => {
  const { mkdtemp, writeFile, readFile } = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const { runCollection } = await import('../lib/pipeline.mjs');
  const dirState = await mkdtemp(path.join(os.tmpdir(), 'intel-house-'));
  const portfolioFile = path.join(dirState, 'portfolio.json');
  await writeFile(portfolioFile, JSON.stringify({ version: 1, companies: [] }));
  const known = new Set(['20037987', '20037958', '20037961', '20035057']);
  const asked = [];
  const client = {
    stats: { requests: 0 },
    getJSON: async url => { if (url.includes('bdif')) return { result: [] }; throw Object.assign(new Error('unexpected ' + url), { code: 'test' }); },
    getText: async url => { throw Object.assign(new Error('unexpected ' + url), { code: 'test' }); },
    getBuffer: async url => {
      asked.push(url);
      if (url.endsWith('/2026FD.zip')) return readFileSync(new URL('2026FD-20261209.zip', dir));
      const id = /\/(\d+)\.pdf$/.exec(url)?.[1];
      // Rapports hors fixtures : contenu non PDF (logique de rejet seule), jamais de données inventées.
      return known.has(id) ? readFileSync(new URL(`ptr-${id}.pdf`, dir)) : Buffer.from('non disponible dans les fixtures');
    },
  };
  await runCollection({ stateDir: dirState, nowIso: '2026-12-09T22:00:00Z', client, portfolioFile, env: { CONGRES_MAX_DOCS: '14', INSIDER_MARKET: '0', LETTRE: '0' } });
  assert.equal(asked.filter(u => u.endsWith('.pdf')).length, 14, 'budget par exécution');
  const view = JSON.parse(await readFile(path.join(dirState, 'public/congres.json'), 'utf8'));
  assert.match(view.avertissement, /13107\(c\)/);
  const members = [...new Set(view.transactions.map(t => t.member.name))].sort();
  assert.deepEqual(members, ['Carol Devine Miller', 'Greg Steube', 'Mike Kelly', 'Sam T. Liccardo']);
  assert.equal(view.rapportsLus, 4);
  assert.equal(view.transactions[0].filingDate, '2026-12-07');
  for (const t of view.transactions) assert.match(t.url, /^https:\/\/disclosures-clerk\.house\.gov\/public_disc\/ptr-pdfs\/2026\/\d+\.pdf$/);
  // Index relu au plus toutes les 6 h ; rapports déjà lus non redemandés.
  asked.length = 0;
  await runCollection({ stateDir: dirState, nowIso: '2026-12-09T23:00:00Z', client, portfolioFile, env: { CONGRES_MAX_DOCS: '14', INSIDER_MARKET: '0', LETTRE: '0' } });
  assert.ok(!asked.some(u => u.endsWith('.zip')));
  assert.ok(!asked.some(u => [...known].some(id => u.endsWith(`/${id}.pdf`))));
});

test('PTR réel : montant « Spouse/DC Over $1,000,000 » et saut de page', { skip: noPdftotext }, async () => {
  const doc = await ptr('20036879');
  assert.equal(doc.stateDst, 'SC03');
  const over = doc.transactions.filter(t => /Over/.test(t.amountText));
  assert.equal(over.length, 3);
  for (const t of over) { assert.equal(t.min, 1000000); assert.equal(t.max, null); assert.equal(t.plus, true); }
  assert.equal(doc.transactions.filter(t => t.min === null).length, 0);
  assert.ok(doc.transactions.every(t => !/W\.S\.B|Rockefeller/.test(t.asset)), 'compte de détention jamais repris');
});

// Tests du module dirigeants (Form 4) et de l'index quotidien EDGAR.
// Documents réels : fixtures/sec/ (provenance dans fixtures/sec/README.md).
// Les tests de classement et de plan 10b5-1 utilisent des données fictives, signalées comme telles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseXML, XMLError, at, txt } from '../lib/xml.mjs';
import { parseOwnershipXML, extractOwnershipXML, rawXmlURL, insiderRows, rankInsiders, TRANSACTION_CODES, normalizeInsiderRow } from '../lib/form4.mjs';
import { parseFormIndex, dailyIndexURL, submissionURL, previousBusinessDays } from '../lib/edgar-index.mjs';
import { currentFeedURL, parseCurrentFeed } from '../lib/edgar-current.mjs';
import { compactInsider } from '../lib/form4.mjs';
import { secFilings } from '../lib/parse.mjs';

const fixture = name => readFileSync(new URL('../fixtures/sec/' + name, import.meta.url), 'utf8');

test('XML : entités, CDATA, espaces de noms, balises auto-fermantes', () => {
  const root = parseXML('<?xml version="1.0"?><!-- note --><a:r xmlns:a="urn:x"><a:b id="F1">AT&amp;T &#233;t&#xE9;</a:b><c><![CDATA[<brut>]]></c><d/></a:r>');
  assert.equal(root.name, 'r');
  assert.equal(txt(at(root, 'b')), 'AT&T été');
  assert.equal(at(root, 'b').attrs.id, 'F1');
  assert.equal(txt(at(root, 'c')), '<brut>');
  assert.ok(at(root, 'd'));
});

test('XML : refus des DTD, des balises mal fermées, des racines multiples et des documents trop grands', () => {
  assert.throws(() => parseXML('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>'), XMLError);
  assert.throws(() => parseXML('<a><b></a></b>'), XMLError);
  assert.throws(() => parseXML('<a>'), XMLError);
  assert.throws(() => parseXML('<a/><b/>'), XMLError);
  assert.throws(() => parseXML('texte<a/>'), XMLError);
  assert.throws(() => parseXML('<a>' + 'x'.repeat(50) + '</a>', { maxLength: 20 }), XMLError);
  assert.throws(() => parseXML('<a>' + '<b>'.repeat(80) + '</b>'.repeat(80) + '</a>'), XMLError);
});

test('Form 4 réel (Snowflake) : exercice puis cinq ventes à prix moyen pondéré', () => {
  const doc = parseOwnershipXML(fixture('form4-snowflake-2022-12-13.xml'));
  assert.equal(doc.documentType, '4');
  assert.deepEqual(doc.issuer, { cik: '0001640147', name: 'Snowflake Inc.', ticker: 'SNOW' });
  assert.equal(doc.owners[0].name, 'Scarpelli Michael');
  assert.deepEqual(doc.owners[0].roles, ['Dirigeant : Chief Financial Officer']);
  assert.equal(doc.aff10b5One, null, 'schéma antérieur à la case 10b5-1');
  const actions = doc.transactions.filter(t => t.table === 'action');
  assert.equal(actions.length, 6);
  assert.equal(actions[0].code, 'M');
  assert.equal(actions[0].direction, 'autre');
  const ventes = actions.filter(t => t.direction === 'vente');
  assert.equal(ventes.length, 5);
  assert.deepEqual([ventes[0].shares, ventes[0].price, ventes[0].value, ventes[0].sharesAfter], [73170, 150.841, 11037035.97, 227927]);
  assert.ok(ventes.every(t => t.priceIsAverage && t.date === '2022-12-13' && t.ownership === 'directe'));
  const derive = doc.transactions.find(t => t.table === 'derive');
  assert.deepEqual([derive.code, derive.exercisePrice, derive.underlying, derive.underlyingShares], ['M', 8.88, 'Class A Common Stock', 200000]);
});

test('Form 4 réel (374Water) : attribution gratuite, jamais présentée comme achat', () => {
  const doc = parseOwnershipXML(fixture('form4-374water-2025-04-30.xml'));
  assert.equal(doc.aff10b5One, false);
  assert.equal(doc.transactions.length, 2);
  for (const t of doc.transactions) {
    assert.equal(t.code, 'A');
    assert.equal(t.direction, 'autre');
    assert.equal(t.value, null, 'prix nul : pas de valeur');
    assert.equal(t.codeLabel, TRANSACTION_CODES.A);
  }
  assert.equal(doc.transactions[0].shares, 757756);
  assert.equal(doc.transactions[1].shares, 757576);
});

test('Form 4 réel (Vertex) : tableau des dérivés seul', () => {
  const doc = parseOwnershipXML(fixture('form4-vertex-derive-2020-10-15.xml'));
  assert.deepEqual(doc.owners[0].roles, ['Administrateur']);
  assert.equal(doc.transactions.length, 1);
  assert.equal(doc.transactions[0].table, 'derive');
  assert.equal(doc.transactions[0].exercisePrice, null);
  assert.equal(doc.transactions[0].noteIds[0], 'F1');
});

test('Soumission EDGAR réelle (AAR Corp) : en-tête et XML intégré', () => {
  const { header, xml } = extractOwnershipXML(fixture('soumission-0001127602-25-001055.txt'));
  assert.deepEqual(header, { accession: '0001127602-25-001055', type: '4', filedAsOf: '2025-01-10', acceptance: '20250110160730' });
  const doc = parseOwnershipXML(xml);
  assert.equal(doc.issuer.ticker, 'AIR');
  assert.deepEqual(doc.owners[0].roles, ['Dirigeant : Senior VP, GC, CAO & Secretary']);
  const [t] = doc.transactions;
  assert.deepEqual([t.code, t.direction, t.shares, t.price, t.value, t.sharesAfter], ['S', 'vente', 1500, 66.903, 100354.5, 37565]);
  const rows = insiderRows(doc, { accession: header.accession, filingDate: header.filedAsOf, scope: 'marche' });
  assert.equal(rows[0].id, 'sec4:0001127602-25-001055:action:0');
  assert.equal(rows[0].owners[0].name, 'Garascia Jessica A.');
  assert.throws(() => insiderRows(doc, { accession: '../x' }));
  assert.throws(() => extractOwnershipXML('<SEC-DOCUMENT>sans XML</SEC-DOCUMENT>'));
});

test('Form 4 : rejet des documents incohérents', () => {
  assert.throws(() => parseOwnershipXML('<autre/>'));
  assert.throws(() => parseOwnershipXML('<ownershipDocument><documentType>4</documentType><issuer><issuerCik>abc</issuerCik></issuer></ownershipDocument>'));
  assert.throws(() => parseOwnershipXML('<ownershipDocument><documentType>10-K</documentType></ownershipDocument>'));
});

// Document fictif minimal pour les deux sources du drapeau 10b5-1 (aucune donnée réelle).
const fictif = (aff, note) => `<ownershipDocument><documentType>4</documentType><issuer><issuerCik>1</issuerCik><issuerName>Exemple fictif Inc</issuerName><issuerTradingSymbol>NONE</issuerTradingSymbol></issuer>
<reportingOwner><reportingOwnerId><rptOwnerCik>2</rptOwnerCik><rptOwnerName>Declarant fictif</rptOwnerName></reportingOwnerId><reportingOwnerRelationship><isDirector>true</isDirector></reportingOwnerRelationship></reportingOwner>
${aff === undefined ? '' : `<aff10b5One>${aff}</aff10b5One>`}<nonDerivativeTable><nonDerivativeTransaction><transactionDate><value>2026-12-01</value></transactionDate>
<transactionCoding><transactionCode>S</transactionCode>${note ? '<footnoteId id="F1"/>' : ''}</transactionCoding><transactionAmounts><transactionShares><value>10</value></transactionShares>
<transactionPricePerShare><value>2.5</value></transactionPricePerShare><transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode></transactionAmounts></nonDerivativeTransaction></nonDerivativeTable>
<footnotes>${note ? '<footnote id="F1">Effected pursuant to a Rule 10b5-1 trading plan.</footnote>' : ''}</footnotes></ownershipDocument>`;

test('Plan 10b5-1 : case du document ou note de la transaction', () => {
  assert.equal(parseOwnershipXML(fictif('1')).transactions[0].plan10b5_1, 'document');
  assert.equal(parseOwnershipXML(fictif('0', true)).transactions[0].plan10b5_1, 'note');
  assert.equal(parseOwnershipXML(fictif(undefined)).transactions[0].plan10b5_1, null);
  assert.equal(parseOwnershipXML(fictif('0')).issuer.ticker, null, 'NONE n’est pas un symbole');
});

test('Classement : ventes par valeur, fenêtre de dates, achats groupés par déclarant principal (données fictives)', () => {
  const real = parseOwnershipXML(fixture('form4-snowflake-2022-12-13.xml'));
  const rows = insiderRows(real, { accession: '0000000000-22-000001', filingDate: '2022-12-15' });
  const ranked = rankInsiders(rows, { nowMs: Date.parse('2022-12-16T00:00:00Z') });
  const sells = rows.filter(r => r.direction === 'vente');
  const total = Math.round(sells.reduce((s, r) => s + r.value, 0) * 100) / 100;
  assert.equal(ranked.ventes.length, 1, 'cinq ordres d’un même dépôt regroupés');
  assert.equal(ranked.ventes[0].lignes, 5);
  assert.equal(ranked.ventes[0].value, total);
  assert.equal(ranked.ventes[0].shares, sells.reduce((s, r) => s + r.shares, 0));
  assert.equal(ranked.ventes[0].prixMin, Math.min(...sells.map(r => r.price)));
  assert.equal(ranked.ventes[0].prixMax, Math.max(...sells.map(r => r.price)));
  assert.equal(ranked.achats.length, 0);
  assert.equal(rankInsiders(rows, { nowMs: Date.parse('2023-02-01T00:00:00Z') }).ventes.length, 0, 'hors fenêtre de 7 jours');
  const achat = (owner, cik, value, joint) => ({
    direction: 'achat', value, date: '2026-12-03', issuer: { cik: '0000000009', name: 'Exemple fictif Inc' },
    owners: [{ cik, name: owner }, ...(joint ? [{ cik: '0000000099', name: 'Fonds fictif' }] : [])],
  });
  const groups = rankInsiders([achat('A fictif', '0000000001', 1000, true), achat('A fictif', '0000000001', 500)], { nowMs: Date.parse('2026-12-05T00:00:00Z') }).groupes;
  assert.equal(groups.length, 0, 'un seul déclarant principal, même avec un co-déclarant');
  const cluster = rankInsiders([achat('A fictif', '0000000001', 1000), achat('B fictif', '0000000002', 2000)], { nowMs: Date.parse('2026-12-05T00:00:00Z') }).groupes;
  assert.equal(cluster.length, 1);
  assert.deepEqual([cluster[0].owners.length, cluster[0].value, cluster[0].transactions], [2, 3000, 2]);
});

test('Index quotidien EDGAR réel : Form 4 dédoublonnés, types à plusieurs mots', () => {
  const rows = parseFormIndex(fixture('index-form-20200318-extrait.idx'));
  assert.equal(rows.length, 14, '15 lignes 4 et 4/A, un dépôt cité deux fois');
  const joint = rows.find(r => r.accession === '0001638599-20-000324');
  assert.deepEqual(joint.filers.map(f => f.name), ['667, L.P.', 'ACADIA PHARMACEUTICALS INC']);
  assert.equal(joint.dateFiled, '2020-03-18');
  assert.equal(rows.filter(r => r.form === '4/A').length, 3);
  const g = parseFormIndex(fixture('index-form-20200318-extrait.idx'), { forms: new Set(['SC 13G/A']) });
  assert.deepEqual(g.map(r => [r.accession, r.filers.length]), [['0001193125-20-077152', 2]]);
  assert.throws(() => parseFormIndex('pas un index'));
  assert.equal(submissionURL(joint.path), 'https://www.sec.gov/Archives/edgar/data/1551139/0001638599-20-000324.txt');
  assert.throws(() => submissionURL('edgar/data/1/../../etc/passwd'));
});

test('Index EDGAR réel du 4 déc. 2026 : en-tête sur deux lignes, dépôts dédoublonnés', () => {
  // Régression : l'en-tête « Form Type … CIK » puis « Date Filed  File Name » faisait rejeter tout l'index.
  const rows = parseFormIndex(fixture('index-form-20261204-extrait.idx'));
  assert.deepEqual(rows.map(r => r.accession), ['0001836988-26-000033', '0001225208-26-009460', '0001140361-26-046917', '0001104659-26-134843']);
  const aes = rows.find(r => r.accession === '0001140361-26-046917');
  assert.equal(aes.form, '4');
  assert.equal(aes.dateFiled, '2026-12-04');
  assert.deepEqual(aes.filers.map(f => f.name).sort(), ['AES CORP', 'ANDERSON GERARD M']);
  assert.equal(rows.find(r => r.form === '4/A').filers.length, 2);
  assert.equal(parseFormIndex(fixture('index-form-20261204-extrait.idx'), { forms: new Set(['144']) }).length, 1);
  assert.throws(() => parseFormIndex('Form Type   Company Name   CIK\n      Date Filed  File Name\npas de tirets\n'));
});

test('Index EDGAR : URL du jour et jours ouvrés précédents', () => {
  assert.equal(dailyIndexURL('2020-03-18'), 'https://www.sec.gov/Archives/edgar/daily-index/2020/QTR1/form.20200318.idx');
  assert.equal(dailyIndexURL('2026-12-08'), 'https://www.sec.gov/Archives/edgar/daily-index/2026/QTR4/form.20261208.idx');
  assert.deepEqual(previousBusinessDays('2026-12-07T10:00:00Z', 2), ['2026-12-04', '2026-12-03'], 'lundi : vendredi et jeudi');
  assert.throws(() => dailyIndexURL('2026-13'));
});

test('SEC : documents principaux mis en forme (xslF345X06, xsl144X01) acceptés, traversée refusée', () => {
  // Données fictives (CIK 1) ; les noms de documents reprennent le format constaté sur EDGAR le 7 déc. 2026.
  const body = { cik: 1, name: 'Exemple fictif Inc', filings: { recent: {
    accessionNumber: ['0000000001-26-000001', '0000000001-26-000002', '0000000001-26-000003', '0000000001-26-000004'],
    primaryDocument: ['xslF345X06/form4.xml', 'xsl144X01/primary_doc.xml', '../xslF345X06/form4.xml', 'xslF345X06/../../x.xml'],
    form: ['4', '144', '4', '4'], filingDate: ['2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03'],
  } } };
  const rows = secFilings(body, '0000000001');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].url, 'https://www.sec.gov/Archives/edgar/data/1/000000000126000001/xslF345X06/form4.xml');
  assert.equal(rows[0].xmlUrl, 'https://www.sec.gov/Archives/edgar/data/1/000000000126000001/form4.xml');
  assert.equal(rawXmlURL(rows[1].url), 'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/primary_doc.xml');
});

test('Flux SEC réel des derniers dépôts (9 déc. 2026) : 100 entrées, 50 dépôts, Form 4 et 4/A seulement', () => {
  const rows = parseCurrentFeed(fixture('flux-derniers-depots-20261209.xml'));
  assert.equal(rows.length, 50);
  assert.ok(rows.every(r => ['4', '4/A'].includes(r.form)));
  assert.ok(rows.every(r => /^edgar\/data\/\d+\/\d{10}-\d{2}-\d{6}\.txt$/.test(r.path) && r.filed === '2026-12-09'));
  const first = rows[0];
  assert.deepEqual([first.accession, first.path, first.updated], ['0002047774-26-000009', 'edgar/data/2047774/0002047774-26-000009.txt', '2026-12-09T12:38:11-05:00']);
  assert.ok(rows.filter(r => r.filers.length === 2).length >= 45, 'déclarant et société pour presque tous les dépôts');
  assert.equal(currentFeedURL({ start: 200 }), 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&owner=only&start=200&count=100&output=atom');
  assert.throws(() => currentFeedURL({ start: -1 }));
  assert.throws(() => parseCurrentFeed('<autre/>'));
});

test('Form 4 réel Nvidia (19 nov. 2026) : quatre ventes regroupées en une opération, prix moyen pondéré', () => {
  const doc = parseOwnershipXML(fixture('form4-nvidia-2026-11-19.xml'));
  const rows = insiderRows(doc, { accession: '0001696841-26-000016', filingDate: '2026-11-21' });
  const sells = rows.filter(r => r.direction === 'vente');
  assert.ok(sells.length >= 4);
  const [v] = rankInsiders(rows, { nowMs: Date.parse('2026-11-22T00:00:00Z') }).ventes;
  assert.equal(v.owners[0].name, 'Teter Timothy S.');
  assert.equal(v.lignes, sells.length);
  assert.equal(v.shares, sells.reduce((s, r) => s + r.shares, 0));
  assert.equal(v.price, Math.round((v.value / v.shares) * 10000) / 10000);
  assert.equal(v.prixMin, 146.0298);
  const c = compactInsider(v);
  assert.deepEqual([c.lignes, c.dateDebut, c.prixMin], [v.lignes, '2026-11-19', 146.0298]);
});

test('Form 4 réel Tesla (8 déc. 2026) : exercice puis vente, seule la vente est classée', () => {
  const doc = parseOwnershipXML(fixture('form4-tesla-2026-12-08.xml'));
  const actions = doc.transactions.filter(t => t.table === 'action');
  assert.deepEqual(actions.map(t => [t.code, t.date, t.shares]), [['M', '2026-12-05', 6538], ['S', '2026-12-07', 2897.5]]);
  const ranked = rankInsiders(insiderRows(doc, { accession: '0001104659-26-135696', filingDate: '2026-12-08' }), { nowMs: Date.parse('2026-12-09T00:00:00Z') });
  assert.equal(ranked.ventes.length, 1);
  assert.equal(ranked.ventes[0].value, 1056781.99);
  assert.deepEqual(ranked.ventes[0].owners[0].roles, ['Dirigeant : Chief Financial Officer']);
});

test('Achats automatiques (ESPP, dividendes) requalifiés ; vente pour l’impôt signalée ; note de détention ignorée', () => {
  // Notes reprises mot pour mot de formulaires 4 réels lus le 9 déc. 2026 (TSMC 0001046179-26-000868,
  // Cummins, Park Dental Partners) ; lignes réduites aux champs utiles.
  const base = { source: 'sec', code: 'P', direction: 'achat', codeLabel: 'Achat sur le marché ou de gré à gré' };
  const espp = normalizeInsiderRow({ ...base, notes: [{ id: 'F1', text: 'Common Shares purchased by the administrator of the issuer\'s Employee Stock Purchase Plan ("ESPP") on behalf of the filer pursuant to terms predetermined by the issuer.' }] });
  assert.equal(espp.direction, 'autre');
  assert.equal(espp.planAuto, 'espp');
  assert.match(espp.codeLabel, /ESPP/);
  const drip = normalizeInsiderRow({ ...base, notes: [{ id: 'F1', text: 'The reported shares were purchased automatically through the dividend reinvestment feature of the reporting person\'s brokerage account usng cash dividends paid on the issuer\'s common stock.' }] });
  assert.equal(drip.planAuto, 'dividendes');
  // Phrase de test (non tirée d'un document) : une note sur la détention ne requalifie pas un achat.
  const holding = normalizeInsiderRow({ ...base, notes: [{ id: 'F2', text: 'Includes 57 shares acquired under the Employee Stock Purchase Plan on November 30, 2026.' }] });
  assert.equal(holding.direction, 'achat');
  assert.equal(normalizeInsiderRow({ ...holding }).direction, 'achat', 'idempotent');
  const cover = normalizeInsiderRow({ source: 'sec', code: 'S', direction: 'vente', notes: [{ id: 'F1', text: 'Represents shares of Common Stock sold to satisfy tax withholding obligations and related fees arising from the December 4, 2026 vesting of previously granted restricted shares.' }] });
  assert.equal(cover.direction, 'vente');
  assert.deepEqual(cover.flags, ['vente_impot']);
  assert.deepEqual(normalizeInsiderRow(cover).flags, ['vente_impot']);
  const amf = normalizeInsiderRow({ source: 'amf', code: 'AMF', direction: 'achat', notes: [{ text: 'ESPP' }] });
  assert.equal(amf.direction, 'achat', 'AMF non concernée');
});

test('Journal d’analyse : achat ESPP requalifié et ventes regroupées (lignes SEC)', async () => {
  const { journalEntries } = await import('../lib/journal.mjs');
  // Ligne réduite d'un formulaire 4 réel (TSMC, note F1 du 9 déc. 2026) ; Nvidia : fixture réelle de ce dépôt.
  const espp = normalizeInsiderRow({ id: 'x', source: 'sec', accession: '0001046179-26-000868', form: '4', code: 'P', direction: 'achat', codeLabel: 'Achat', shares: 10, price: 1, value: 10,
    issuer: { name: 'TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD' }, owners: [{ name: 'Wei Che-Chia', roles: ['Dirigeant'] }],
    notes: [{ id: 'F1', text: 'Common Shares purchased by the administrator of the issuer\'s Employee Stock Purchase Plan ("ESPP") on behalf of the filer pursuant to terms predetermined by the issuer.' }] });
  const [e] = journalEntries([espp], { at: '2026-12-09T19:27:00Z' });
  assert.equal(e.type, 'ecarte');
  assert.match(e.texte, /ESPP.*écarté des achats/);
  const doc = parseOwnershipXML(fixture('form4-nvidia-2026-11-19.xml'));
  const rows = insiderRows(doc, { accession: '0001045810-26-000150', url: 'https://www.sec.gov/Archives/edgar/data/1045810/x.xml', filingDate: '2026-11-19', scope: 'portefeuille' });
  const [n] = journalEntries(rows, { at: '2026-12-09T19:27:00Z' });
  assert.equal(n.type, 'vente');
  assert.match(n.texte, /Cession, \d+ ordres regroupés/);
  assert.equal(n.devise, 'USD');
});

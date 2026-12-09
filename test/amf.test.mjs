// Tests du lecteur AMF sur des déclarations réelles publiées dans la BDIF (fixtures/amf, provenance dans le README).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseList, parseDeclarationText, amfRows, documentURL, listURL, frenchDate, amfNumber, businessDaysBetween } from '../lib/amf.mjs';
import { pdfToText } from '../lib/pdf.mjs';
import { rankInsiders } from '../lib/form4.mjs';

const dir = new URL('../fixtures/amf/', import.meta.url);
const text = n => readFileSync(new URL(n + '.txt', dir), 'utf8');
const list = parseList(JSON.parse(readFileSync(new URL('liste-bdif-dd-20261209.json', dir), 'utf8')));
const rowsOf = numero => {
  const item = list.find(i => i.numero === numero);
  return amfRows(parseDeclarationText(text(numero)), { url: documentURL(item.path), publishedAt: item.publishedAt });
};
let hasPdftotext = true;
try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch { hasPdftotext = false; }

test('liste BDIF réelle : 50 déclarations DD, chemins de documents contrôlés', () => {
  assert.equal(list.length, 50);
  assert.deepEqual(list[0], { numero: '2026DD1165220', publishedAt: '2026-12-09T17:10:08.874Z', societe: 'NEXANS', jeton: 'RS00003553',
    path: '2026/2026DD1165220/08585306661CE2FF7E84218DB674E84960C90C60599368F7698031BBBB778319.pdf' });
  assert.equal(documentURL(list[0].path), 'https://bdif.amf-france.org/back/api/v1/documents/' + list[0].path);
  assert.throws(() => documentURL('2026/../../etc/passwd'));
  assert.throws(() => parseList({}));
  assert.equal(listURL({ size: 50 }), 'https://bdif.amf-france.org/back/api/v1/informations?TypesInformation=DD&From=0&Size=50');
  assert.throws(() => listURL({ size: 500 }));
});

test('formats AMF : dates françaises, nombres, jours ouvrés', () => {
  assert.equal(frenchDate('07 décembre 2026'), '2026-12-07');
  assert.equal(frenchDate('1 fevrier 2026'), '2026-02-01');
  assert.equal(frenchDate('31 février 2026'), null);
  assert.deepEqual(amfNumber('20 000.0000'), { value: 20000, currency: null });
  assert.deepEqual(amfNumber('194.4538 Euro'), { value: 194.4538, currency: 'Euro' });
  assert.equal(amfNumber('abc').value, null);
  assert.equal(businessDaysBetween('2026-12-04', '2026-12-08'), 2, 'vendredi vers mardi');
  assert.equal(businessDaysBetween('2026-09-21', '2026-12-07'), 55);
});

test('Air Liquide : cession sur le marché du président du conseil, 13 861 444,68 €', () => {
  const [r] = rowsOf('2026DD1165147');
  assert.deepEqual([r.issuer.name, r.issuer.lei, r.owners[0].name, r.owners[0].roles[0]], ["L'AIR LIQUIDE", r.issuer.lei, 'BENOIT POTIER', "PRESIDENT DU CONSEIL D'ADMINISTRATION"]);
  assert.match(r.issuer.lei, /^[A-Z0-9]{20}$/);
  assert.deepEqual([r.direction, r.codeLabel, r.shares, r.price, r.value, r.date, r.receptionDate, r.filingDate], ['vente', 'Cession sur le marché', 71284, 194.4538, 13861444.68, '2026-12-08', '2026-12-09', '2026-12-09']);
  assert.deepEqual(r.flags, []);
});

test('Wendel et AXA : remises d’actions de performance, jamais présentées comme des achats', () => {
  const [w] = rowsOf('2026DD1164894');
  assert.deepEqual([w.owners[0].name, w.direction, w.codeLabel], ['Laurent MIGNON', 'autre', 'Remise d’actions gratuites ou de performance']);
  assert.ok(w.flags.includes('hors_marche'));
  assert.match(w.notes[0].text, /Acquisition définitive d'actions de performance/);
  const [a] = rowsOf('2026DD1164716');
  assert.deepEqual([a.owners[0].name, a.direction, a.price, a.value], ['Thomas BUBERL', 'autre', 0, null]);
  assert.ok(a.flags.includes('lie_plan'));
});

test('Elior : aller-retour du même jour neutralisé, déclaration tardive de 55 jours ouvrés', () => {
  const rows = rowsOf('2026DD1164571');
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.direction, 'autre');
    assert.ok(r.flags.includes('aller_retour') && r.flags.includes('tardive:55'));
  }
  assert.equal(rankInsiders(rows, { nowMs: Date.parse('2026-09-22T00:00:00Z') }).achats.length, 0);
});

test('achats réels : Nexans (marché) et Eramet (souscription) ; Ubisoft hors marché via une personne morale liée', () => {
  const [n] = rowsOf('2026DD1165220');
  assert.deepEqual([n.direction, n.codeLabel, n.shares, n.value], ['achat', 'Achat sur le marché', 600, 58165.38]);
  const [e] = rowsOf('2026DD1164816');
  assert.deepEqual([e.direction, e.codeLabel, e.value], ['achat', 'Souscription', 585816.21]);
  const [u] = rowsOf('2026DD1164961');
  assert.deepEqual([u.direction, u.codeLabel, u.owners[0].name, u.owners[0].personneMorale.lieeA], ['autre', 'Acquisition hors marché', 'GUILLEMOT BROTHERS LTD LIMITED', 'Christian GUILLEMOT']);
});

test('Dassault Systèmes : deux cessions liées à un plan, regroupées en vente groupée ; TotalEnergies : parts de fonds', () => {
  const rows = [...rowsOf('2026DD1164867'), ...rowsOf('2026DD1164861')];
  assert.ok(rows.every(r => r.direction === 'vente' && r.flags.includes('lie_plan')));
  assert.deepEqual(rows.map(r => r.value), [470000, 217548.19]);
  const ranked = rankInsiders(rows, { nowMs: Date.parse('2026-12-09T12:00:00Z') });
  assert.equal(ranked.ventesGroupees.length, 1);
  assert.deepEqual([ranked.ventesGroupees[0].owners.length, ranked.ventesGroupees[0].value], [2, 687548.19]);
  const [t] = rowsOf('2026DD1164596');
  assert.ok(t.flags.some(f => f.startsWith('instrument:FIE - TOTALENERGIES')));
});

test('toutes les déclarations réelles se lisent sans erreur', () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.txt'));
  assert.equal(files.length, 11);
  for (const f of files) assert.ok(parseDeclarationText(readFileSync(new URL(f, dir), 'utf8')).transactions.length >= 1, f);
  assert.throws(() => parseDeclarationText('texte quelconque'));
});

test('pdftotext : le PDF réel donne le texte de référence', { skip: !hasPdftotext && 'pdftotext absent' }, async () => {
  const pdf = readFileSync(new URL('2026DD1165147.pdf', dir));
  assert.equal(await pdfToText(pdf), text('2026DD1165147'));
  await assert.rejects(pdfToText(Buffer.from('pas un pdf')));
});

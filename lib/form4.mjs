// Déclarations de dirigeants américains (SEC, formulaires 3, 4 et 5, format XML « ownershipDocument »).
// Une transaction n'est présentée comme achat ou vente que pour les codes P et S : les attributions,
// exercices d'options, retenues fiscales et donations gardent leur libellé propre.
import { at, kid, kids, parseXML, txt, walk } from './xml.mjs';
import { validCalendarDate } from './parse.mjs';

export const OWNERSHIP_FORMS = new Set(['3', '3/A', '4', '4/A', '5', '5/A']);

// Codes de transaction des instructions générales du formulaire 4 (point 8).
export const TRANSACTION_CODES = {
  P: 'Achat sur le marché ou de gré à gré',
  S: 'Vente sur le marché ou de gré à gré',
  V: 'Transaction déclarée volontairement par anticipation',
  A: 'Attribution ou octroi par l’émetteur',
  D: 'Cession à l’émetteur',
  F: 'Paiement du prix d’exercice ou de l’impôt par remise de titres',
  I: 'Transaction discrétionnaire (règle 16b-3(f))',
  M: 'Exercice ou conversion d’un dérivé exempté',
  C: 'Conversion d’un dérivé',
  E: 'Expiration d’une position dérivée courte',
  H: 'Expiration ou annulation d’une position dérivée longue',
  O: 'Exercice d’un dérivé hors de la monnaie',
  X: 'Exercice d’un dérivé dans ou à la monnaie',
  G: 'Donation',
  L: 'Petite acquisition (règle 16a-6)',
  W: 'Acquisition ou cession par succession',
  Z: 'Dépôt ou retrait d’un trust de vote',
  J: 'Autre acquisition ou cession (voir note)',
  K: 'Transaction sur contrat d’échange (equity swap)',
  U: 'Cession dans une offre publique liée à un changement de contrôle',
};

// Achats déclarés en code P mais exécutés automatiquement pour le compte du dirigeant (plan d'achat d'actions des
// salariés, réinvestissement de dividendes, plan retraite) : aucune décision d'achat, donc ni « achat » au sens du
// classement ni signal d'achats groupés (constaté le 9 déc. 2026 : 30 dirigeants de TSMC « acheteurs » le même
// jour via l'ESPP). Ventes pour régler l'impôt (« sell-to-cover ») : signalées, sans être retirées des ventes.
const AUTO_PLANS = [
  ['espp', /employee stock purchase plan|\bESPP\b/i],
  ['dividendes', /dividend reinvestment|\bDRIP\b|reinvest(?:ed|ment) of (?:cash )?dividends/i],
  ['retraite', /\b401\(k\)|employee savings plan|deferred compensation plan/i],
];
export const AUTO_PLAN_LABELS = {
  espp: 'Achat automatique par le plan d’achat d’actions des salariés (ESPP)',
  dividendes: 'Réinvestissement automatique de dividendes',
  retraite: 'Achat automatique par un plan d’épargne retraite',
};
const SELL_TO_COVER = /sell[- ]to[- ]cover|sold (?:solely )?to (?:cover|satisfy|pay) (?:the )?(?:applicable )?(?:tax|withholding)|to (?:cover|satisfy) (?:the )?(?:applicable )?tax withholding/i;
const noteTexts = notes => (notes || []).map(n => (typeof n === 'string' ? n : n?.text || ''));
// Une note sur la détention après l'opération (« Includes 120 shares acquired under the ESPP ») ne qualifie pas
// l'achat déclaré : elle est ignorée.
const HOLDINGS_NOTE = /^\s*(?:\(\d+\)\s*)?(?:includes|including|consists of|the (?:amount|number|total) (?:of securities )?(?:reported|shown)[^.]{0,40}includes)\b/i;
export function automaticPlan(notes) {
  const texts = noteTexts(notes).filter(t => !HOLDINGS_NOTE.test(t));
  for (const [id, re] of AUTO_PLANS) if (texts.some(t => re.test(t))) return id;
  return null;
}

// Requalification idempotente d'une ligne SEC (à la lecture et sur l'état déjà stocké).
export function normalizeInsiderRow(row) {
  // Date d'opération postérieure à la déclaration (ex. « 25 novembre 2027 » reçu le 4 déc. 2026) : donnée gardée
  // telle que déclarée, mais signalée ; les tris et fenêtres utilisent alors la date de déclaration.
  const declared = (row.receptionDate || row.filingDate || '').slice(0, 10);
  if (row.date && declared && row.date > declared) row.flags = [...new Set([...(row.flags || []), 'date_posterieure'])];
  if (row.source === 'amf') return row;
  if (row.code === 'P' && row.direction === 'achat') {
    const plan = automaticPlan(row.notes);
    if (plan) { row.direction = 'autre'; row.planAuto = plan; row.codeLabel = AUTO_PLAN_LABELS[plan]; }
  }
  if (row.code === 'S' && row.direction === 'vente' && noteTexts(row.notes).some(t => SELL_TO_COVER.test(t))) {
    row.flags = [...new Set([...(row.flags || []), 'vente_impot'])];
  }
  return row;
}

const DECIMAL = /^-?\d{1,15}(\.\d{1,8})?$/;
const number = value => (DECIMAL.test(value) ? Number(value) : null);
const flag = node => {
  const value = txt(node).toLowerCase();
  return value === '1' || value === 'true' ? true : value === '0' || value === 'false' ? false : null;
};
const cik10 = value => (/^\d{1,10}$/.test(value) ? value.padStart(10, '0') : null);
const date = value => (validCalendarDate(value) ? value : null);

function field(node, path) {
  const target = at(node, path);
  if (!target) return { value: '', notes: [] };
  return {
    value: txt(kid(target, 'value'), 200),
    notes: kids(target, 'footnoteId').map(f => f.attrs.id).filter(id => /^[A-Za-z0-9_-]{1,10}$/.test(id || '')),
  };
}

function noteIds(node) {
  const ids = new Set();
  walk(node, child => { if (child.name === 'footnoteId' && /^[A-Za-z0-9_-]{1,10}$/.test(child.attrs.id || '')) ids.add(child.attrs.id); });
  return [...ids];
}

export function ownerRoles(owner) {
  const roles = [];
  if (owner.isDirector) roles.push('Administrateur');
  if (owner.isOfficer) roles.push(owner.officerTitle ? `Dirigeant : ${owner.officerTitle}` : 'Dirigeant');
  if (owner.isTenPercentOwner) roles.push('Actionnaire de plus de 10 %');
  if (owner.isOther) roles.push(owner.otherText ? `Autre : ${owner.otherText}` : 'Autre');
  return roles;
}

function parseTransaction(node, table, index, footnotes, aff10b5One) {
  const code = txt(at(node, 'transactionCoding/transactionCode'), 2).toUpperCase();
  const shares = field(node, 'transactionAmounts/transactionShares');
  const price = field(node, 'transactionAmounts/transactionPricePerShare');
  const acquiredDisposed = field(node, 'transactionAmounts/transactionAcquiredDisposedCode').value.toUpperCase();
  const after = field(node, 'postTransactionAmounts/sharesOwnedFollowingTransaction');
  const ids = noteIds(node);
  const notes = ids.map(id => footnotes[id]).filter(Boolean);
  const sharesValue = number(shares.value);
  const priceValue = number(price.value);
  const plan = notes.some(n => /10b5-1/i.test(n)) ? 'note' : aff10b5One === true ? 'document' : null;
  const direction = code === 'P' && acquiredDisposed === 'A' ? 'achat'
    : code === 'S' && acquiredDisposed === 'D' ? 'vente' : 'autre';
  const row = {
    table,
    index,
    security: field(node, 'securityTitle').value,
    date: date(field(node, 'transactionDate').value),
    code: TRANSACTION_CODES[code] ? code : code ? 'inconnu:' + code.replace(/[^A-Z0-9]/g, '') : 'absent',
    codeLabel: TRANSACTION_CODES[code] || 'Code non reconnu',
    direction,
    acquiredDisposed: acquiredDisposed === 'A' || acquiredDisposed === 'D' ? acquiredDisposed : null,
    shares: sharesValue,
    price: priceValue,
    priceIsAverage: price.notes.some(id => /weighted[- ]average/i.test(footnotes[id] || '')),
    value: sharesValue !== null && priceValue !== null && priceValue > 0 ? Math.round(sharesValue * priceValue * 100) / 100 : null,
    sharesAfter: number(after.value),
    ownership: field(node, 'ownershipNature/directOrIndirectOwnership').value.toUpperCase() === 'I' ? 'indirecte' : 'directe',
    ownershipNature: field(node, 'ownershipNature/natureOfOwnership').value || null,
    plan10b5_1: plan,
    noteIds: ids,
  };
  if (table === 'derive') {
    row.exercisePrice = number(field(node, 'conversionOrExercisePrice').value);
    row.underlying = field(node, 'underlyingSecurity/underlyingSecurityTitle').value || null;
    row.underlyingShares = number(field(node, 'underlyingSecurity/underlyingSecurityShares').value);
  }
  return row;
}

export function parseOwnershipXML(xml) {
  const root = parseXML(xml, { maxLength: 2_000_000 });
  if (root.name !== 'ownershipDocument') throw new Error('Form 4 : racine ownershipDocument absente');
  const documentType = txt(kid(root, 'documentType'), 8);
  if (!OWNERSHIP_FORMS.has(documentType)) throw new Error('Form 4 : type de document non pris en charge');
  const issuerCik = cik10(txt(at(root, 'issuer/issuerCik'), 12));
  if (!issuerCik) throw new Error('Form 4 : CIK de l’émetteur invalide');
  const ticker = txt(at(root, 'issuer/issuerTradingSymbol'), 12).toUpperCase();
  const owners = kids(root, 'reportingOwner').map(owner => {
    const rel = kid(owner, 'reportingOwnerRelationship');
    const entry = {
      cik: cik10(txt(at(owner, 'reportingOwnerId/rptOwnerCik'), 12)),
      name: txt(at(owner, 'reportingOwnerId/rptOwnerName'), 160),
      isDirector: flag(kid(rel, 'isDirector')) === true,
      isOfficer: flag(kid(rel, 'isOfficer')) === true,
      isTenPercentOwner: flag(kid(rel, 'isTenPercentOwner')) === true,
      isOther: flag(kid(rel, 'isOther')) === true,
      officerTitle: txt(kid(rel, 'officerTitle'), 120) || null,
      otherText: txt(kid(rel, 'otherText'), 120) || null,
    };
    entry.roles = ownerRoles(entry);
    return entry;
  }).filter(owner => owner.cik && owner.name);
  if (!owners.length) throw new Error('Form 4 : aucun déclarant identifiable');
  const footnotes = {};
  for (const note of kids(kid(root, 'footnotes'), 'footnote')) {
    if (/^[A-Za-z0-9_-]{1,10}$/.test(note.attrs.id || '')) footnotes[note.attrs.id] = txt(note, 1500);
  }
  const aff10b5One = kid(root, 'aff10b5One') ? flag(kid(root, 'aff10b5One')) : null;
  const transactions = [
    ...kids(kid(root, 'nonDerivativeTable'), 'nonDerivativeTransaction').map((node, i) => parseTransaction(node, 'action', i, footnotes, aff10b5One)),
    ...kids(kid(root, 'derivativeTable'), 'derivativeTransaction').map((node, i) => parseTransaction(node, 'derive', i, footnotes, aff10b5One)),
  ];
  return {
    documentType,
    periodOfReport: date(txt(kid(root, 'periodOfReport'), 12)),
    issuer: {
      cik: issuerCik,
      name: txt(at(root, 'issuer/issuerName'), 160),
      ticker: /^[A-Z0-9.-]{1,10}$/.test(ticker) && !['NONE', 'N/A', 'NA'].includes(ticker) ? ticker : null,
    },
    owners,
    aff10b5One,
    transactions,
    footnotes,
    remarks: txt(kid(root, 'remarks'), 1500) || null,
    signatureDate: date(txt(at(root, 'ownerSignature/signatureDate'), 12)),
  };
}

// Soumission complète EDGAR (.txt) : en-tête SGML puis documents ; le XML du formulaire est entre <XML> et </XML>.
export function extractOwnershipXML(submission) {
  if (typeof submission !== 'string' || submission.length > 10_000_000) throw new Error('soumission EDGAR invalide');
  const header = {
    accession: /ACCESSION NUMBER:\s*(\d{10}-\d{2}-\d{6})/.exec(submission)?.[1] || null,
    type: /CONFORMED SUBMISSION TYPE:\s*([^\r\n]{1,20})/.exec(submission)?.[1].trim() || null,
    filedAsOf: (d => (d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null))(/FILED AS OF DATE:\s*(\d{8})/.exec(submission)?.[1]),
    acceptance: /<ACCEPTANCE-DATETIME>(\d{14})/.exec(submission)?.[1] || null,
  };
  for (const match of submission.matchAll(/<XML>([\s\S]*?)<\/XML>/g)) {
    const body = match[1].trim();
    if (body.includes('<ownershipDocument')) return { header, xml: body };
  }
  throw new Error('soumission EDGAR sans document ownershipDocument');
}

// Le document principal déclaré par EDGAR pour un Form 4 est souvent la version mise en forme
// (« xslF345X06/form4.xml ») ; le XML brut porte le même nom à la racine du dossier.
export function rawXmlURL(url) {
  const parsed = new URL(url);
  parsed.pathname = parsed.pathname.replace(/\/xsl[A-Za-z0-9_]{1,30}\/([^/]+\.xml)$/i, '/$1');
  return parsed.href;
}

// Lignes à plat pour l'état : une ligne par transaction, avec déclarant, émetteur et provenance.
export function insiderRows(doc, { accession, filingDate = null, acceptedAt = null, url = null, scope = 'portefeuille', companies = [] }) {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(accession || '')) throw new Error('numéro d’enregistrement invalide');
  const owners = doc.owners.map(o => ({ cik: o.cik, name: o.name, roles: o.roles }));
  return doc.transactions.map(t => ({
    id: `sec4:${accession}:${t.table}:${t.index}`,
    source: 'sec',
    kind: 'insider',
    status: 'official_filing',
    scope,
    companies,
    form: doc.documentType,
    accession,
    filingDate,
    acceptedAt,
    url,
    issuer: doc.issuer,
    owners,
    ...t,
    notes: t.noteIds.map(id => ({ id, text: doc.footnotes[id] })).filter(n => n.text).slice(0, 6),
  })).map(normalizeInsiderRow);
}

const DAY = 86_400_000;
// Date retenue pour trier et fenêtrer : date d'opération, sauf si elle est postérieure à la déclaration.
export const effectiveDate = row => {
  const declared = (row.receptionDate || row.filingDate || '').slice(0, 10) || null;
  return row.date && (!declared || row.date <= declared) ? row.date : declared || row.date || null;
};
const transactionTime = row => Date.parse((effectiveDate(row) || '1970-01-01') + 'T00:00:00Z');

// Un dépôt peut déclarer plusieurs ordres (ex. quatre ventes le même jour à des prix différents) :
// on les regroupe par dépôt, sens et déclarant principal. Prix affiché = moyenne pondérée calculée.
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
export function aggregateByFiling(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (row.direction === 'autre' || row.value === null || row.shares === null) continue;
    const key = `${row.accession}|${row.direction}|${row.owners?.[0]?.cik || ''}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...row, lignes: 1, dateDebut: row.date, prixMin: row.price, prixMax: row.price });
      continue;
    }
    group.lignes++;
    group.shares = round(group.shares + row.shares, 4);
    group.value = round(group.value + row.value, 2);
    group.price = round(group.value / group.shares, 4);
    group.priceIsAverage = true;
    group.prixMin = Math.min(group.prixMin, row.price);
    group.prixMax = Math.max(group.prixMax, row.price);
    if (row.date && (!group.dateDebut || row.date < group.dateDebut)) group.dateDebut = row.date;
    if (row.date && (!group.date || row.date > group.date)) group.date = row.date;
    if (row.sharesAfter !== null) group.sharesAfter = row.sharesAfter;
    if (row.plan10b5_1 === 'note' || (row.plan10b5_1 && !group.plan10b5_1)) group.plan10b5_1 = row.plan10b5_1;
  }
  return [...groups.values()];
}

// Classement éditorial : plus gros achats et plus grosses ventes par dépôt (codes P et S, valeur connue),
// achats groupés (au moins deux déclarants distincts achetant le même titre sur la fenêtre).
export function rankInsiders(rows, { nowMs, days = 7, clusterDays = 14, limit = 20 } = {}) {
  const inWindow = rows.filter(r => r.value !== null && nowMs - transactionTime(r) <= days * DAY && transactionTime(r) <= nowMs + DAY);
  const recent = aggregateByFiling(inWindow);
  const byValue = (a, b) => b.value - a.value;
  const achats = recent.filter(r => r.direction === 'achat').sort(byValue).slice(0, limit);
  const ventes = recent.filter(r => r.direction === 'vente').sort(byValue).slice(0, limit);
  const groupsFor = direction => {
    const groups = new Map();
    for (const row of rows) {
      if (row.direction !== direction || nowMs - transactionTime(row) > clusterDays * DAY) continue;
      const key = row.issuer.cik || row.issuer.lei || row.issuer.name;
      if (!groups.has(key)) groups.set(key, { issuer: row.issuer, owners: new Map(), value: 0, from: row.date, to: row.date, rows: 0, currency: row.currency || 'USD' });
      const group = groups.get(key);
      // Déclarant principal seulement : un dépôt conjoint (un fonds et son gérant) ne fait pas un groupe.
      const primary = row.owners[0];
      if (primary) group.owners.set(primary.cik || primary.name, primary.name);
      group.value += row.value || 0;
      group.rows++;
      if (row.date && (!group.from || row.date < group.from)) group.from = row.date;
      if (row.date && (!group.to || row.date > group.to)) group.to = row.date;
    }
    return [...groups.values()]
      .filter(g => g.owners.size >= 2)
      .map(g => ({ issuer: g.issuer, owners: [...g.owners.values()], value: Math.round(g.value * 100) / 100, from: g.from, to: g.to, transactions: g.rows, currency: g.currency }))
      .sort((a, b) => b.owners.length - a.owners.length || b.value - a.value)
      .slice(0, limit);
  };
  const groupes = groupsFor('achat');
  const ventesGroupees = groupsFor('vente');
  return { achats, ventes, groupes, ventesGroupees };
}

// Forme publique compacte d'une transaction (sans notes longues ni champs internes).
export function compactInsider(r) {
  return {
    id: r.id, date: r.date, filingDate: r.filingDate, form: r.form, accession: r.accession, url: r.url, scope: r.scope,
    issuer: r.issuer, owners: r.owners, table: r.table, security: r.security, code: r.code, codeLabel: r.codeLabel,
    direction: r.direction, shares: r.shares, price: r.price, priceIsAverage: r.priceIsAverage, value: r.value,
    sharesAfter: r.sharesAfter, ownership: r.ownership, plan10b5_1: r.plan10b5_1,
    ...(r.lignes > 1 ? { lignes: r.lignes, dateDebut: r.dateDebut, prixMin: r.prixMin, prixMax: r.prixMax } : {}),
    ...(r.source === 'amf' ? { source: 'amf', currency: /^eur/i.test(r.currency || 'Euro') ? 'EUR' : r.currency, flags: r.flags, lieu: r.lieu, nature: r.nature, receptionDate: r.receptionDate } : {}),
    ...(r.source !== 'amf' && r.flags?.length ? { flags: r.flags } : {}),
    ...(r.planAuto ? { planAuto: r.planAuto } : {}),
  };
}

// Vue « Qui achète, qui vend » : classement sur 7 jours, dernières opérations par société suivie,
// état de couverture de l'index quotidien (pour afficher honnêtement ce qui a été lu).
export function insidersView(state, { nowMs, portfolio, days = 7 }) {
  const all = Object.values(state.insiders || {});
  const rows = all.filter(r => r.source !== 'amf');
  const fr = all.filter(r => r.source === 'amf');
  const ranked = rankInsiders(rows, { nowMs, days });
  const rankedFr = rankInsiders(fr, { nowMs, days });
  const byDate = (a, b) => (b.date || b.filingDate || '').localeCompare(a.date || a.filingDate || '');
  const parSociete = {};
  for (const company of portfolio.companies) {
    const own = all.filter(r => r.companies?.includes(company.id)).sort(byDate).slice(0, 15).map(compactInsider);
    if (own.length) parSociete[company.id] = own;
  }
  const index = Object.entries(state.insiderIndex || {}).sort().map(([day, e]) => ({
    jour: day, statut: e.status, documents: e.documents ?? null, restants: e.pending?.length ?? 0, termineLe: e.completedAt || null,
  }));
  const recentFr = fr.filter(r => nowMs - Date.parse((r.filingDate || r.date) + 'T00:00:00Z') <= 30 * DAY);
  return {
    fenetreJours: days,
    achats: ranked.achats.map(compactInsider),
    ventes: ranked.ventes.map(compactInsider),
    groupes: ranked.groupes,
    ventesGroupees: ranked.ventesGroupees,
    france: {
      achats: rankedFr.achats.map(compactInsider),
      ventes: rankedFr.ventes.map(compactInsider),
      groupes: rankedFr.groupes,
      ventesGroupees: rankedFr.ventesGroupees,
      tardives: recentFr.filter(r => r.flags?.some(f => f.startsWith('tardive:')))
        .sort((a, b) => (b.filingDate || '').localeCompare(a.filingDate || '')).slice(0, 20).map(compactInsider),
      remises: recentFr.filter(r => /Remise d.actions gratuites/.test(r.codeLabel)).sort(byDate).slice(0, 20).map(compactInsider),
      declarationsLues: Object.values(state.amfDocs || {}).filter(d => d.status === 'ok').length,
      methode: 'Déclarations des dirigeants publiées par l’AMF (BDIF). Achat = acquisition ou souscription payée, hors remise ' +
        'd’actions gratuites ou de performance ; vente = cession. Aller-retour du même jour neutralisé. Déclaration tardive : ' +
        'plus de 3 jours ouvrés entre l’opération et la réception par l’AMF (jours fériés non déduits).',
    },
    parSociete,
    couverture: { index, documentsLus: Object.values(state.insiderDocs || {}).filter(d => d.status === 'ok').length },
    methode: 'Formulaires 4 déposés à la SEC. Achat = code P, vente = code S ; valeur = titres × prix déclaré ' +
      '(prix moyen pondéré quand la note l’indique). Date d’opération et date de dépôt distinctes. Aucun conseil en investissement.',
  };
}

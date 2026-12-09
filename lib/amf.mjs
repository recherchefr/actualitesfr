// Déclarations des dirigeants publiées par l'AMF (BDIF, type d'information « DD »).
// Liste : API JSON https://bdif.amf-france.org/back/api/v1/informations ; document : PDF bilingue
// (français puis anglais), converti en texte par pdftotext puis lu champ par champ (partie française).
// Lecture prudente : un « achat » n'est retenu que pour une acquisition ou une souscription payée,
// hors attribution d'actions gratuites ou de performance ; les allers-retours sont neutralisés.

export const BDIF = 'https://bdif.amf-france.org';
export const listURL = ({ from = 0, size = 100 } = {}) => {
  if (!Number.isInteger(from) || from < 0 || from > 10_000 || !Number.isInteger(size) || size < 1 || size > 100) throw new Error('pagination invalide');
  return `${BDIF}/back/api/v1/informations?TypesInformation=DD&From=${from}&Size=${size}`;
};

const PATH = /^\d{4}\/\d{4}DD\d{4,10}\/[0-9A-F]{64}\.pdf$/;
export function documentURL(docPath) {
  if (!PATH.test(docPath || '')) throw new Error('chemin de document BDIF invalide');
  return `${BDIF}/back/api/v1/documents/${docPath}`;
}

// Liste BDIF : une entrée par déclaration publiée (numéro, date, société, document PDF).
export function parseList(body) {
  if (!body || !Array.isArray(body.result)) throw new Error('liste BDIF invalide');
  const out = [];
  for (const item of body.result) {
    if (!Array.isArray(item.typesInformation) || !item.typesInformation.includes('DD')) continue;
    const numero = typeof item.numero === 'string' && /^\d{4}DD\d{4,10}$/.test(item.numero) ? item.numero : null;
    const doc = (item.documents || []).find(d => d && d.accessible !== false && PATH.test(d.path || ''));
    const published = Date.parse(item.datePublication);
    if (!numero || !doc || Number.isNaN(published)) continue;
    const societe = (item.societes || []).find(s => s?.role === 'SocieteConcernee') || item.societes?.[0] || {};
    out.push({
      numero,
      publishedAt: new Date(published).toISOString(),
      societe: String(societe.raisonSociale || '').slice(0, 160),
      jeton: /^[A-Z]{2}\d{4,10}$/.test(societe.jeton || '') ? societe.jeton : null,
      path: doc.path,
    });
  }
  return out;
}

const MONTHS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function frenchDate(value) {
  const m = /^(\d{1,2})\s+([a-zéûè]+)\s+(\d{4})$/i.exec(String(value || '').trim());
  const month = m && MONTHS[plain(m[2])];
  if (!month) return null;
  const iso = `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return new Date(iso + 'T00:00:00Z').toISOString().slice(0, 10) === iso ? iso : null;
}

// « 20 000.0000 » ou « 23.5000 Euro » : séparateur de milliers espace, décimale point.
export function amfNumber(value) {
  const m = /^(-?[\d\s  ]{1,20}(?:\.\d{1,8})?)\s*([A-Za-zÀ-ÿ ]{0,20})$/.exec(String(value || '').trim());
  if (!m) return { value: null, currency: null };
  const n = Number(m[1].replace(/[\s  ]/g, ''));
  return { value: Number.isFinite(n) ? n : null, currency: m[2].trim() || null };
}

const LABELS = [
  ['date', /^DATE DE LA TRANSACTION\s*:\s*(.*)$/],
  ['lieu', /^LIEU DE LA TRANSACTION\s*:\s*(.*)$/],
  ['nature', /^NATURE DE LA TRANSACTION\s*:\s*(.*)$/],
  ['instrument', /^DESCRIPTION DE L'INSTRUMENT FINANCIER\s*:\s*(.*)$/],
  ['code', /^CODE D'IDENTIFICATION DE L'INSTRUMENT FINANCIER\s*:\s*(.*)$/],
  ['prixUnitaire', /^PRIX UNITAIRE\s*:\s*(.*)$/],
  ['volume', /^VOLUME\s*:\s*(.*)$/],
  ['prix', /^PRIX\s*:\s*(.*)$/],
  ['lie', /^D'ACTIONS GRATUITES OU DE PERFORMANCES\s*:\s*(.*)$/],
  ['reception', /^DATE DE RECEPTION DE LA NOTIFICATION\s*:\s*(.*)$/],
  ['commentaires', /^COMMENTAIRES\s*:\s*(.*)$/],
  ['emetteur', /^NOM\s*:\s*(.*)$/],
  ['lei', /^LEI\s*:\s*(.*)$/],
  ['notification', /^NOTIFICATION INITIALE \/ MODIFICATION\s*:\s*(.*)$/],
];
const HEADERS = /^(DETAIL DE LA TRANSACTION(?: \d+)?|INFORMATION DETAILLEE PAR OPERATION|INFORMATIONS AGREGEES|COORDONNEES DE L'EMETTEUR|TRANSACTION LIEE A L'EXERCICE.*|INFORMATION|NOM \/FONCTION.*|PERSONNE ETROITEMENT LIEE\s*:.*)$/;
const TEXT_FIELDS = new Set(['nature', 'instrument', 'lieu', 'commentaires', 'notification', 'emetteur']);

// Texte pdftotext d'une déclaration : partie française seulement (avant la mention de protection des données).
export function parseDeclarationText(raw) {
  if (typeof raw !== 'string' || raw.length > 200_000) throw new Error('texte de déclaration invalide');
  const text = raw.replace(/[‘’]/g, "'").replace(/\r/g, '');
  const fr = text.split(/"Les données à caractère personnel/)[0];
  const lines = fr.split('\n').map(l => l.trim());
  const numero = /^(\d{4}DD\d{4,10})$/.exec(lines[0] || '')?.[1] || null;
  const isin = /^([A-Z]{2}[A-Z0-9]{9}\d)\s+-\s+DD\d+$/.exec(lines[1] || '')?.[1] || null;
  const publication = frenchDate(lines.find((l, i) => i > 1 && i < 6 && frenchDate(l)) || '');
  const doc = { numero, isin, publication, declarant: null, fonction: null, personneMorale: null, notification: null, emetteur: null, lei: null, reception: null, commentaires: '', transactions: [] };

  let field = null; let mode = null; let tx = null; let pendingPrice = null;
  const declarantLines = [];
  let inDeclarant = false;
  for (const line of lines) {
    if (/PERSONNE ETROITEMENT LIEE\s*:/.test(line)) { inDeclarant = true; field = null; continue; }
    if (inDeclarant) {
      if (!line) { if (declarantLines.length) inDeclarant = false; continue; }
      if (/^NOTIFICATION INITIALE/.test(line)) inDeclarant = false;
      else { declarantLines.push(line); continue; }
    }
    if (!line) { if (field !== 'commentaires') field = null; continue; }
    if (/^DETAIL DE LA TRANSACTION(\s+\d+)?$/.test(line)) {
      tx = { date: null, lieu: '', nature: '', instrument: '', code: null, operations: [], prix: null, volume: null, devise: null, lie: null };
      doc.transactions.push(tx); mode = null; field = null; continue;
    }
    if (line === 'INFORMATION DETAILLEE PAR OPERATION') { mode = 'detail'; field = null; continue; }
    if (line === 'INFORMATIONS AGREGEES') { mode = 'agrege'; field = null; continue; }
    const hit = LABELS.find(([, re]) => re.test(line));
    if (hit) {
      const [key, re] = hit;
      const value = re.exec(line)[1].trim();
      field = TEXT_FIELDS.has(key) ? key : null;
      if (key === 'emetteur') doc.emetteur = value;
      else if (key === 'lei') doc.lei = /^[A-Z0-9]{20}$/.test(value) ? value : null;
      else if (key === 'notification') doc.notification = value;
      else if (key === 'reception') doc.reception = frenchDate(value);
      else if (key === 'commentaires') doc.commentaires = value;
      else if (tx) {
        if (key === 'date') tx.date = frenchDate(value);
        else if (key === 'lieu' || key === 'nature' || key === 'instrument') tx[key] = value;
        else if (key === 'code') tx.code = value || null;
        else if (key === 'lie') tx.lie = /^OUI/i.test(value) ? true : /^NON/i.test(value) ? false : null;
        else if (key === 'prixUnitaire') pendingPrice = amfNumber(value);
        else if (key === 'prix' && mode === 'agrege') { const p = amfNumber(value); tx.prix = p.value; tx.devise = p.currency; }
        else if (key === 'volume') {
          const v = amfNumber(value).value;
          if (mode === 'agrege') tx.volume = v;
          else if (pendingPrice) { tx.operations.push({ prix: pendingPrice.value, volume: v }); tx.devise ||= pendingPrice.currency; pendingPrice = null; }
        }
      }
      continue;
    }
    if (HEADERS.test(line)) { field = null; continue; }
    if (field === 'commentaires') doc.commentaires += (doc.commentaires ? ' ' : '') + line;
    else if (field && tx && ['nature', 'instrument', 'lieu'].includes(field)) tx[field] += ' ' + line;
    else if (field === 'emetteur') doc.emetteur += ' ' + line;
  }
  const declarant = declarantLines.join(' ').replace(/\s+/g, ' ').trim();
  const morale = /^(.+?)\s*,?\s*personne morale liée à\s+(.+?),\s*(.+)$/i.exec(declarant);
  if (morale) { doc.declarant = morale[1].trim(); doc.personneMorale = { lieeA: morale[2].trim() }; doc.fonction = morale[3].trim(); }
  else { const i = declarant.indexOf(','); doc.declarant = (i > 0 ? declarant.slice(0, i) : declarant).trim() || null; doc.fonction = i > 0 ? declarant.slice(i + 1).trim() : null; }
  doc.commentaires = doc.commentaires.replace(/\s+/g, ' ').trim().slice(0, 1500);
  if (!doc.numero || !doc.emetteur || !doc.declarant || !doc.transactions.length) throw new Error('déclaration AMF incomplète');
  return doc;
}

// Jours ouvrés (lundi à vendredi) entre deux dates ISO ; les jours fériés ne sont pas déduits.
export function businessDaysBetween(fromIso, toIso) {
  if (!fromIso || !toIso || toIso < fromIso) return null;
  let n = 0;
  const d = new Date(fromIso + 'T00:00:00Z');
  const end = new Date(toIso + 'T00:00:00Z');
  while (d < end) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

const SELL = /cession|vente|sale|disposal/;
const BUY = /acquisition|achat|souscription|purchase|subscription/;
const GRANT = /performance|gratuite|attribution|definitiv|vesting|retraite/;

// Lecture d'une transaction : sens retenu pour le classement, libellé et repères vérifiables.
export function classify(tx, doc) {
  const nature = plain(tx.nature);
  const offMarket = /hors plate-?forme|outside a trading venue/.test(plain(tx.lieu));
  const comments = plain(doc.commentaires);
  const grant = GRANT.test(nature) || GRANT.test(comments) || tx.prix === 0;
  const flags = [];
  if (tx.lie) flags.push('lie_plan');
  if (offMarket) flags.push('hors_marche');
  if (!/^action|^share/.test(plain(tx.instrument))) flags.push('instrument:' + tx.instrument.slice(0, 80));
  let direction = 'autre';
  let label = tx.nature.slice(0, 160) || 'Nature non précisée';
  if (SELL.test(nature) && !BUY.test(nature)) {
    direction = 'vente';
    label = offMarket ? 'Cession hors marché' : 'Cession sur le marché';
  } else if (BUY.test(nature) && !SELL.test(nature)) {
    if (grant) label = 'Remise d’actions gratuites ou de performance';
    else if (/souscription|subscription/.test(nature)) { direction = 'achat'; label = 'Souscription'; }
    else if (!offMarket && tx.prix > 0) { direction = 'achat'; label = 'Achat sur le marché'; }
    else label = 'Acquisition hors marché';
  }
  return { direction, label, flags };
}

// Lignes à plat pour l'état, au même format que les Form 4 (champs communs), montants en euros.
export function amfRows(doc, { url, publishedAt, scope = 'marche', companies = [] }) {
  const delay = tx => businessDaysBetween(tx.date, doc.reception);
  const rows = doc.transactions.map((tx, index) => {
    const { direction, label, flags } = classify(tx, doc);
    const lateBy = delay(tx);
    if (lateBy !== null && lateBy > 3) flags.push('tardive:' + lateBy);
    const value = typeof tx.prix === 'number' && typeof tx.volume === 'number' && tx.prix > 0 ? Math.round(tx.prix * tx.volume * 100) / 100 : null;
    return {
      id: `amf:${doc.numero}:${index}`,
      source: 'amf', kind: 'insider', status: 'official_filing', scope, companies, form: 'DD',
      accession: doc.numero, filingDate: (publishedAt || '').slice(0, 10) || doc.publication, acceptedAt: publishedAt || null, url,
      issuer: { name: doc.emetteur, lei: doc.lei, isin: doc.isin, ticker: null },
      owners: [{ cik: doc.declarant, name: doc.declarant, roles: [doc.fonction].filter(Boolean), personneMorale: doc.personneMorale }],
      table: 'action', index, security: tx.instrument, date: tx.date, code: 'AMF', codeLabel: label, direction,
      acquiredDisposed: direction === 'vente' ? 'D' : direction === 'achat' ? 'A' : null,
      shares: tx.volume, price: tx.prix, priceIsAverage: tx.operations.length > 1, value, currency: tx.devise || 'Euro',
      sharesAfter: null, ownership: doc.personneMorale ? 'indirecte' : 'directe', ownershipNature: null,
      plan10b5_1: null, flags, nature: tx.nature, lieu: tx.lieu, receptionDate: doc.reception,
      notes: doc.commentaires ? [{ id: 'commentaires', text: doc.commentaires }] : [],
    };
  });
  // Aller-retour : cession et acquisition du même volume, le même jour, dans la même déclaration.
  for (const sell of rows.filter(r => r.direction === 'vente')) {
    const buy = rows.find(r => r.direction === 'achat' && r.date === sell.date && r.shares === sell.shares);
    if (buy) for (const r of [sell, buy]) { r.direction = 'autre'; r.codeLabel = 'Aller-retour (cession et acquisition le même jour)'; r.flags.push('aller_retour'); }
  }
  return rows;
}

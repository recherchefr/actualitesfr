// Élus américains : rapports de transactions périodiques (PTR) des membres de la Chambre des représentants, déposés
// au titre du STOCK Act et publiés par le Clerk of the House. Index annuel (ZIP contenant un XML), puis un PDF par
// rapport. Les rapports déposés sur papier sont des images : signalés « non lisibles », jamais devinés.
// Usage : diffusion d'information au grand public par un média uniquement (5 U.S.C. § 13107(c)) ; ni offre payante,
// ni flux vendu.
import { kid, kids, parseXML, txt } from './xml.mjs';

export const CLERK = 'https://disclosures-clerk.house.gov';
export const indexZipURL = year => `${CLERK}/public_disc/financial-pdfs/${Number(year)}FD.zip`;
export function ptrURL(year, docId) {
  if (!/^\d{4}$/.test(String(year)) || !/^\d{4,10}$/.test(String(docId))) throw new Error('identifiant de rapport invalide');
  return `${CLERK}/public_disc/ptr-pdfs/${year}/${docId}.pdf`;
}

const usDate = s => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim());
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
};

// Index annuel : une entrée par déclaration ; FilingType « P » = rapport de transactions périodique.
export function parseIndexXML(xml, { types = ['P'] } = {}) {
  const root = parseXML(String(xml).replace(/^﻿/, ''), { maxLength: 5_000_000, maxNodes: 200_000 });
  const out = [];
  for (const m of kids(root, 'Member')) {
    const f = name => txt(kid(m, name));
    const type = f('FilingType');
    if (types && !types.includes(type)) continue;
    const docId = f('DocID');
    if (!/^\d{4,10}$/.test(docId)) continue;
    out.push({
      docId, type, year: f('Year'), filingDate: usDate(f('FilingDate')),
      prefix: f('Prefix') || null, first: f('First'), last: f('Last'), suffix: f('Suffix') || null,
      stateDst: f('StateDst'),
    });
  }
  return out;
}

export const OWNER_LABELS = { SP: 'conjoint', JT: 'détention commune', DC: 'enfant à charge' };
export const TYPE_LABELS = { P: 'Achat', S: 'Vente', 'S (partial)': 'Vente partielle', E: 'Échange' };
export const ASSET_LABELS = {
  ST: 'actions', OP: 'options sur actions', GS: 'titres d’État', CS: 'obligations d’entreprise',
  EF: 'fonds indiciel coté (ETF)', MF: 'fonds commun de placement', HN: 'fonds non coté',
};

const START = /^\s*(?:(SP|JT|DC)\s+)?(\S.*?)\s+(S \(partial\)|P|S|E)\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s*(.*)$/;
const amountParts = s => (String(s).match(/\$[\d,]+/g) || []).map(x => Number(x.replace(/[$,]/g, '')));

// Texte d'un PTR (pdftotext -layout) : en-tête et opérations.
export function parsePTRText(raw) {
  const text = String(raw).replace(/\r/g, '');
  const lines = text.split('\n');
  const field = re => { const m = re.exec(text); return m ? m[1].trim() : null; };
  const doc = {
    filingId: field(/Filing ID #(\d+)/),
    name: field(/^Name:\s+(.+)$/m),
    status: field(/^Status:\s+(.+)$/m),
    stateDst: field(/^State\/District:\s*([A-Z]{2}\d{2})/m),
    signedDate: usDate(field(/Digitally Signed:.*,\s*(\d{2}\/\d{2}\/\d{4})/)),
    transactions: [],
  };
  let cur = null;
  const close = () => { if (cur) doc.transactions.push(cur); cur = null; };
  for (const line of lines) {
    const m = START.exec(line);
    if (m) {
      close();
      const amounts = amountParts(m[6]);
      cur = {
        owner: m[1] || null, asset: m[2].replace(/\s+/g, ' ').trim(), type: m[3], date: usDate(m[4]), notificationDate: usDate(m[5]),
        amountText: m[6].trim(), amounts, pendingAmount: /-\s*$/.test(m[6].trim()) || /Over\s*$/i.test(m[6].trim()) || !/\$/.test(m[6]), status: null,
      };
      continue;
    }
    if (!cur) continue;
    if (/^\s*\*\s*For the complete list/.test(line) || /^\s*I\s+V\s+D\s*$/.test(line)) { close(); continue; }
    const st = /^\s+F\s+S\s+:\s*(.+)$/.exec(line);
    if (st) { cur.status = st[1].trim(); cur.done = true; continue; }
    if (/^\s+(S\s+O|D|C|L)\s*:/.test(line)) { cur.done = true; continue; }
    if (cur.done) continue;
    // Suite de l'actif (colonne gauche) et fin de la fourchette de montant (colonne droite) sur la ligne suivante.
    const parts = line.trim().split(/\s{3,}/);
    if (!line.trim()) continue;
    for (const part of parts) {
      if (/^\$[\d,]+$/.test(part) && cur.pendingAmount) {
        cur.amounts.push(...amountParts(part));
        cur.amountText = (cur.amountText + ' ' + part).trim();
        cur.pendingAmount = false;
      }
      else if (!/^\$/.test(part)) cur.asset = (cur.asset + ' ' + part).replace(/\s+/g, ' ').trim();
    }
  }
  close();
  for (const t of doc.transactions) {
    const tk = /\(([A-Z][A-Z0-9.\-]{0,9})\)/.exec(t.asset);
    const at = /\[([A-Z]{2})\]\s*$/.exec(t.asset);
    t.ticker = tk ? tk[1] : null;
    t.assetType = at ? at[1] : null;
    t.min = t.amounts[0] ?? null;
    t.max = t.amounts[1] ?? null;
    // « Over $1,000,000 » ou « Spouse/DC Over $1,000,000 » : seulement un plancher.
    if (/\bOver\b/i.test(t.amountText)) { t.max = null; t.plus = true; }
    delete t.pendingAmount; delete t.done; delete t.amounts;
  }
  return doc;
}

const DAY = 86_400_000;
const daysBetween = (a, b) => (a && b ? Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY) : null);

// Lignes publiées : une par opération, avec le délai de déclaration (STOCK Act : au plus 45 jours après l'opération).
// Nom d'élu tel que saisi par le Clerk, sans civilité (« Hon. », « Mr ») glissée dans les champs du nom.
export const memberName = n => String(n || '').replace(/^Hon\.\s*/, '').replace(/(^|\s)(Mr|Mrs|Ms|Miss|Dr)\.?(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();

export function congresRows(doc, { docId, year, filingDate, url, member }) {
  return doc.transactions.map((t, i) => {
    const delai = daysBetween(t.date, filingDate || doc.signedDate);
    return {
      id: `house:${docId}:${i}`,
      source: 'house',
      docId: String(docId),
      url,
      filingDate: filingDate || doc.signedDate,
      member: { name: memberName([member?.first, member?.last].filter(Boolean).join(' ') || doc.name), stateDst: doc.stateDst || member?.stateDst || null, chambre: 'Chambre des représentants' },
      owner: t.owner,
      ownerLabel: t.owner ? OWNER_LABELS[t.owner] || t.owner : 'l’élu',
      asset: t.asset.replace(/\s*\[[A-Z]{2}\]\s*$/, ''),
      ticker: t.ticker,
      assetType: t.assetType,
      assetLabel: ASSET_LABELS[t.assetType] || null,
      type: t.type,
      direction: t.type === 'P' ? 'achat' : t.type.startsWith('S') ? 'vente' : 'autre',
      typeLabel: TYPE_LABELS[t.type] || t.type,
      date: t.date,
      notificationDate: t.notificationDate,
      montantMin: t.min,
      montantMax: t.max,
      montantPlus: !!t.plus,
      delaiJours: delai,
      tardive: delai !== null && delai > 45,
      statut: t.status,
    };
  });
}

// Vue publique des élus : opérations récentes, rapports illisibles (papier) signalés, avertissement d'usage.
export function congresView(state, { nowIso, limit = 200 }) {
  const rows = Object.values(state.congres || {}).sort((a, b) => (b.filingDate || '').localeCompare(a.filingDate || '') || (b.date || '').localeCompare(a.date || ''));
  const docs = Object.entries(state.congresDocs || {});
  return {
    generatedAt: nowIso,
    chambre: 'Congrès des États-Unis : Chambre des représentants et Sénat',
    source: 'Clerk of the House et Secrétariat du Sénat (eFD), rapports de transactions périodiques (STOCK Act)',
    avertissement: 'Données publiées pour l’information du public. Leur usage commercial est interdit par la loi américaine (5 U.S.C. § 13107(c)), sauf par les médias pour l’information du public.',
    rapportsLus: docs.filter(([, d]) => d.status === 'ok').length,
    illisibles: docs.filter(([, d]) => d.status === 'illisible').map(([docId, d]) => ({ docId, url: d.url, filingDate: d.filingDate, member: d.member, stateDst: d.stateDst, chambre: d.chambre || 'Chambre des représentants' }))
      .sort((a, b) => (b.filingDate || '').localeCompare(a.filingDate || '')).slice(0, 30),
    operations: rows.length,
    tardives: rows.filter(r => r.tardive).length,
    transactions: rows.slice(0, limit),
  };
}

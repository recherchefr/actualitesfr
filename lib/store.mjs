// État incrémental : dédoublonnage par identifiant stable, dates de première et dernière
// observation, rétention bornée, écriture atomique (fichier temporaire puis renommage).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const RETENTION = {
  mediaDays: 7, mediaPerCompany: 300, socialDays: 7, filingDays: 400, runs: 168,
  // Dirigeants : historique long pour le portefeuille suivi, fenêtre courte pour le reste du marché.
  insiderPortfolioDays: 400, insiderMarketDays: 21, insiderMarketRows: 30_000, insiderDocDays: 30, insiderIndexDays: 10,
};
const DAY = 86_400_000;

export const emptyState = () => ({
  version: 1,
  media: {},
  filings: {},
  social: {},
  identities: {},
  volumes: {},
  sourceHealth: {},
  runs: [],
  insiders: {},
  insiderDocs: {},
  insiderIndex: {},
  insiderFeed: { pending: [], lastUpdated: null },
  amfDocs: {},
  cooldowns: {},
  journal: [],
  congres: {},
  congresDocs: {},
  congresIndex: {},
});

export async function loadState(file) {
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw error;
  }
  const state = JSON.parse(raw);
  if (state?.version !== 1) throw new Error('unsupported state version');
  return { ...emptyState(), ...state };
}

export function mergeRecords(bucket, rows, nowIso) {
  const added = [];
  for (const row of rows) {
    const existing = bucket[row.id];
    if (existing) {
      existing.lastSeen = nowIso;
      existing.companies = [...new Set([...(existing.companies || []), ...(row.companies || [])])];
    } else {
      bucket[row.id] = { ...row, firstSeen: nowIso, lastSeen: nowIso };
      added.push(row.id);
    }
  }
  return added;
}

export function pruneState(state, nowMs) {
  for (const [id, record] of Object.entries(state.media)) {
    const reference = Date.parse(record.seenAt || record.firstSeen);
    if (!(nowMs - reference <= RETENTION.mediaDays * DAY)) delete state.media[id];
  }
  const byCompany = new Map();
  for (const record of Object.values(state.media)) {
    const key = record.companies?.[0] || '';
    if (!byCompany.has(key)) byCompany.set(key, []);
    byCompany.get(key).push(record);
  }
  for (const records of byCompany.values()) {
    records.sort((a, b) => Date.parse(b.seenAt || b.firstSeen) - Date.parse(a.seenAt || a.firstSeen));
    for (const record of records.slice(RETENTION.mediaPerCompany)) delete state.media[record.id];
  }
  for (const [id, record] of Object.entries(state.social || {})) {
    const reference = Date.parse(record.createdAt || record.firstSeen);
    if (!(nowMs - reference <= RETENTION.socialDays * DAY)) delete state.social[id];
  }
  for (const [id, record] of Object.entries(state.filings)) {
    const reference = Date.parse(record.filingDate + 'T00:00:00Z');
    if (!(nowMs - reference <= RETENTION.filingDays * DAY)) delete state.filings[id];
  }
  const insiderTime = r => Date.parse((r.date || r.filingDate) + 'T00:00:00Z');
  const market = [];
  for (const [id, record] of Object.entries(state.insiders || {})) {
    // France (AMF) : historique long, volume réduit (quelques dizaines de déclarations par jour).
    const long = record.scope === 'portefeuille' || record.scope === 'milliardaire' || record.source === 'amf';
    const days = long ? RETENTION.insiderPortfolioDays : RETENTION.insiderMarketDays;
    if (!(nowMs - insiderTime(record) <= days * DAY)) delete state.insiders[id];
    else if (!long) market.push(record);
  }
  market.sort((a, b) => insiderTime(b) - insiderTime(a));
  for (const record of market.slice(RETENTION.insiderMarketRows)) delete state.insiders[record.id];
  for (const [accession, doc] of Object.entries(state.insiderDocs || {})) {
    const days = doc.scope === 'portefeuille' || doc.scope === 'milliardaire' ? RETENTION.insiderPortfolioDays : RETENTION.insiderDocDays;
    if (!(nowMs - Date.parse(doc.at) <= days * DAY)) delete state.insiderDocs[accession];
  }
  // Élus : opérations gardées 400 jours ; rapports lus gardés 90 jours (au-delà de la fenêtre de 60 jours relue).
  for (const [id, row] of Object.entries(state.congres || {})) {
    if (!(nowMs - Date.parse((row.filingDate || row.date || '1970-01-01') + 'T00:00:00Z') <= RETENTION.insiderPortfolioDays * DAY)) delete state.congres[id];
  }
  for (const [docId, doc] of Object.entries(state.congresDocs || {})) {
    if (!(nowMs - Date.parse(doc.at) <= 90 * DAY)) delete state.congresDocs[docId];
  }
  for (const [numero, doc] of Object.entries(state.amfDocs || {})) {
    if (!(nowMs - Date.parse(doc.at) <= RETENTION.insiderDocDays * DAY)) delete state.amfDocs[numero];
  }
  for (const day of Object.keys(state.insiderIndex || {})) {
    if (!(nowMs - Date.parse(day + 'T00:00:00Z') <= RETENTION.insiderIndexDays * DAY)) delete state.insiderIndex[day];
  }
  state.runs = state.runs.slice(-RETENTION.runs);
  return state;
}

export async function writeAtomic(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = file + '.tmp-' + process.pid;
  await writeFile(temporary, typeof content === 'string' ? content : JSON.stringify(content, null, 1));
  await rename(temporary, file);
}

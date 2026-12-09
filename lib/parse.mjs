// Normalisation et contrôle de schéma des réponses de sources.
// Chaque enregistrement porte sa source, sa nature (statut) et ses dates distinctes
// (date d'observation ou de dépôt, jamais confondue avec la date de collecte).
import { createHash } from 'node:crypto';

export const sha256 = value => createHash('sha256').update(value).digest('hex');

export function safeURL(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname)) return null;
    if (/\.(local|internal|localhost|test|invalid)$/i.test(url.hostname)) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

export const text = (value, max = 240) =>
  typeof value === 'string' ? Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, max).join('') : '';

// "20261207T121500Z" -> "2026-12-07T12:15:00Z"
export function gdeltDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})Z?$/.exec(String(value || ''));
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  const stamp = Date.parse(iso);
  return Number.isFinite(stamp) && new Date(stamp).toISOString() === iso.replace('Z', '.000Z') ? iso : null;
}

export function gdeltArticles(body, { companyId = null, limit = 100 } = {}) {
  if (!body || typeof body !== 'object') throw new Error('GDELT schema invalid');
  // GDELT renvoie {} quand aucune actualité ne correspond : c'est un résultat vide valide.
  if (body.articles === undefined) return [];
  if (!Array.isArray(body.articles)) throw new Error('GDELT schema invalid');
  const seen = new Set();
  const rows = [];
  for (const article of body.articles.slice(0, limit)) {
    const url = safeURL(article?.url);
    const title = text(article?.title, 300);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    rows.push({
      id: sha256(url),
      source: 'gdelt',
      kind: 'media_link',
      status: 'media_link_unverified',
      title,
      url,
      domain: new URL(url).hostname,
      language: text(article.language, 40),
      sourceCountry: text(article.sourcecountry, 60),
      seenAt: gdeltDate(article.seendate),
      companies: companyId ? [companyId] : [],
    });
  }
  return rows;
}

export function gdeltVolume(body) {
  if (!body || typeof body !== 'object') throw new Error('GDELT timeline schema invalid');
  if (body.timeline === undefined) return [];
  if (!Array.isArray(body.timeline)) throw new Error('GDELT timeline schema invalid');
  const series = body.timeline[0];
  if (!series) return [];
  if (!Array.isArray(series.data)) throw new Error('GDELT timeline schema invalid');
  return series.data.flatMap(point => {
    const date = gdeltDate(point?.date);
    const value = typeof point?.value === 'number' ? point.value : NaN;
    return date && Number.isFinite(value) && value >= 0 ? [{ date, value }] : [];
  });
}

const FORM_CATEGORIES = [
  [/^8-K/, 'evenement'],
  [/^(10-K|10-Q|20-F|40-F|6-K|10-KT|10-QT)/, 'rapport'],
  [/^(3|4|5|144)(\/A)?$/, 'initie'],
  [/^(SC 13[DG]|SCHEDULE 13[DG]|13F)/, 'participation'],
  [/^(DEF 14A|DEFA14A|PRE 14A|DEFM14A|DEF 14C)/, 'assemblee'],
  [/^(S-1|S-3|S-4|S-8|F-1|F-3|424B)/, 'titres'],
];

export function formCategory(form) {
  for (const [pattern, category] of FORM_CATEGORIES) if (pattern.test(form)) return category;
  return 'autre';
}

export function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const stamp = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value;
}

export function validLEI(value) {
  if (typeof value !== 'string' || !/^[A-Z0-9]{18}[0-9]{2}$/.test(value)) return false;
  let remainder = 0;
  for (const char of value) {
    const n = char.charCodeAt(0);
    remainder = (remainder * (n >= 65 ? 100 : 10) + (n >= 65 ? n - 55 : n - 48)) % 97;
  }
  return remainder === 1;
}

export function secFilings(body, cik, { limit = 40 } = {}) {
  if (!/^\d{10}$/.test(cik) || String(body?.cik ?? '').padStart(10, '0') !== cik) {
    throw new Error('SEC identity mismatch');
  }
  const recent = body?.filings?.recent;
  const required = ['accessionNumber', 'form', 'filingDate', 'primaryDocument'];
  if (!recent || required.some(key => !Array.isArray(recent[key]))) throw new Error('SEC schema invalid');
  const rows = [];
  for (let i = 0; i < Math.min(limit, recent.accessionNumber.length); i++) {
    const accession = recent.accessionNumber[i];
    const document = recent.primaryDocument[i];
    const filingDate = recent.filingDate[i];
    const form = recent.form[i];
    if (typeof accession !== 'string' || !/^\d{10}-\d{2}-\d{6}$/.test(accession)) continue;
    // Un Form 4 ou 144 a pour document principal une version mise en forme : « xslF345X06/form4.xml ».
    const doc = typeof document === 'string' ? /^(?:(xsl[A-Za-z0-9_]{1,30})\/)?([a-zA-Z0-9._-]{1,120})$/.exec(document) : null;
    if (!doc || doc[2] === '.' || doc[2] === '..') continue;
    if (!validCalendarDate(filingDate)) continue;
    if (typeof form !== 'string' || !form) continue;
    const folder = 'https://www.sec.gov/Archives/edgar/data/' + Number(cik) + '/' + accession.replaceAll('-', '') + '/';
    const accepted = text(recent.acceptanceDateTime?.[i], 40);
    const items = text(recent.items?.[i], 120)
      .split(',')
      .map(item => item.trim())
      .filter(item => /^\d\.\d{2}$/.test(item));
    rows.push({
      id: 'sec:' + accession,
      source: 'sec',
      kind: 'filing',
      status: 'official_filing',
      cik,
      company: text(body.name),
      form: text(form, 30),
      category: formCategory(form),
      items,
      description: text(recent.primaryDocDescription?.[i], 160),
      filingDate,
      reportDate: validCalendarDate(recent.reportDate?.[i]) ? recent.reportDate[i] : null,
      acceptedAt: Number.isNaN(Date.parse(accepted)) ? null : new Date(accepted).toISOString(),
      accession,
      url: folder + document,
      xmlUrl: /\.xml$/i.test(doc[2]) ? folder + doc[2] : null,
    });
  }
  return rows;
}

export function gleifCandidates(body) {
  if (!Array.isArray(body?.data)) throw new Error('GLEIF schema invalid');
  return body.data.slice(0, 20).flatMap(record => {
    const lei = record?.id;
    const entity = record?.attributes?.entity;
    const name = text(entity?.legalName?.name);
    if (!validLEI(lei) || !name) return [];
    const otherNames = [...(Array.isArray(entity.otherNames) ? entity.otherNames : []), ...(Array.isArray(entity.transliteratedOtherNames) ? entity.transliteratedOtherNames : [])]
      .map(other => text(other?.name)).filter(Boolean).slice(0, 10);
    return [{
      lei,
      legalName: name,
      otherNames,
      jurisdiction: text(entity.jurisdiction, 30),
      country: text(entity.legalAddress?.country, 2),
      entityStatus: text(entity.status, 30),
      registrationStatus: text(record.attributes.registration?.status, 30),
      lastUpdate: text(record.attributes.registration?.lastUpdateDate, 40),
      url: 'https://search.gleif.org/#/record/' + lei,
    }];
  });
}

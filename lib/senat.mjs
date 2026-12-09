// Élus américains, Sénat : rapports de transactions périodiques (PTR, STOCK Act) publiés sur le site eFD du
// Secrétariat du Sénat (efdsearch.senate.gov). L'accès passe par l'acceptation des conditions d'utilisation
// (« I understand the prohibitions on obtaining and use of financial disclosure reports »), acceptées au nom du
// projet par son porteur le 9 décembre 2026. Usage : information du grand public par un média uniquement
// (5 U.S.C. § 13107(c)) ; ni offre payante, ni flux vendu.
// Rapports électroniques : tableau HTML lu ligne à ligne. Rapports déposés sur papier : signalés, jamais devinés.

export const SENAT = 'https://efdsearch.senate.gov';
const PTR_TYPE = '[11]';

const decode = s => String(s || '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, '\'').replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const text = s => decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const usDate = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
const usDateOut = iso => { const [y, m, d] = iso.split('-'); return `${m}/${d}/${y}`; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function reportURL(kind, id) {
  if (!['ptr', 'paper'].includes(kind) || !UUID.test(String(id))) throw new Error('identifiant de rapport du Sénat invalide');
  return `${SENAT}/search/view/${kind}/${id}/`;
}

// Jeton CSRF du formulaire d'accord.
export function agreementToken(html) {
  const m = /name="csrfmiddlewaretoken" value="([A-Za-z0-9]{20,128})"/.exec(html || '');
  if (!m || !/name="prohibition_agreement"/.test(html)) throw new Error('formulaire d’accord du Sénat introuvable');
  return m[1];
}

// Petite réserve de cookies de session (nom=valeur), sans attribut conservé.
export class CookieJar {
  constructor() { this.map = new Map(); }
  store(setCookies = []) {
    for (const c of setCookies) {
      const [pair] = String(c).split(';');
      const i = pair.indexOf('=');
      if (i > 0) this.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  get(name) { return this.map.get(name) || ''; }
  header() { return [...this.map].map(([k, v]) => `${k}=${v}`).join('; '); }
}

// Liste renvoyée par /search/report/data/ (format DataTables) : une ligne par rapport.
export function parseReportList(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (!data || !Array.isArray(data.data)) throw new Error('liste du Sénat illisible');
  const out = [];
  for (const row of data.data) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const link = /href="\/search\/view\/(ptr|paper)\/([0-9a-f-]{36})\/"[^>]*>([^<]*)</.exec(row[3] || '');
    if (!link || !UUID.test(link[2])) continue;
    out.push({
      id: link[2], kind: link[1], title: text(link[3]),
      first: text(row[0]), last: text(row[1]), filer: text(row[2]),
      receivedDate: usDate(row[4]),
      amendment: /amendment/i.test(link[3]),
    });
  }
  return { total: Number(data.recordsTotal) || out.length, reports: out };
}

export const OWNERS = { Self: null, Spouse: 'SP', Joint: 'JT', Child: 'DC', 'Dependent Child': 'DC' };
const TYPES = {
  Purchase: { type: 'P', direction: 'achat', label: 'Achat' },
  'Sale (Full)': { type: 'S', direction: 'vente', label: 'Vente totale' },
  'Sale (Partial)': { type: 'S (partial)', direction: 'vente', label: 'Vente partielle' },
  Sale: { type: 'S', direction: 'vente', label: 'Vente' },
  Exchange: { type: 'E', direction: 'autre', label: 'Échange' },
};
export const ASSET_TYPES = {
  Stock: 'actions', 'Stock Option': 'options', 'Municipal Security': 'obligations municipales',
  'Corporate Bond': 'obligations d’entreprise', 'Mutual Fund': 'fonds', 'Non-Public Stock': 'actions non cotées',
  'Other Securities': 'autres titres', Cryptocurrency: 'cryptoactifs', Other: 'autre actif',
};

// Fourchette légale : « $1,001 - $15,000 », « Over $50,000,000 ».
export function amountRange(raw) {
  const t = text(raw);
  const nums = [...t.matchAll(/\$\s?([\d,]+)/g)].map(m => Number(m[1].replace(/,/g, '')));
  if (/^over\b/i.test(t) && nums.length) return { min: nums[0], max: null, plus: true, text: t };
  return { min: nums[0] ?? null, max: nums[1] ?? null, plus: false, text: t };
}

// Rapport électronique : en-tête (nom, date de dépôt) et tableau des opérations.
export function parsePTRHtml(html) {
  const h1 = text((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1]);
  if (!/Periodic Transaction Report/i.test(h1)) throw new Error('rapport PTR du Sénat attendu');
  const filer = text((/<h2 class="filedReport">([\s\S]*?)<\/h2>/.exec(html) || [])[1]);
  const filed = usDate((/Filed\s+(\d{2}\/\d{2}\/\d{4})/.exec(html) || [])[1]);
  const body = (/<tbody>([\s\S]*?)<\/tbody>/.exec(html) || [])[1] || '';
  const transactions = [];
  for (const tr of body.match(/<tr>[\s\S]*?<\/tr>/g) || []) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    if (tds.length < 8) continue;
    // Nom principal ; pour une obligation, taux et échéance (bloc « Rate/Coupon », « Matures »). Les blocs
    // « Company » et « Description » des autres actifs ne sont pas repris.
    const parts = tds[4].split(/<div/i);
    const terms = parts.slice(1).map(p => text('<div' + p)).filter(p => /^Rate\/Coupon:|^Matures:/.test(p)).join(' ');
    const assetMain = [text(parts[0]), terms].filter(Boolean).join(' ');
    const assetType = text(tds[5]);
    let ticker = text(tds[3]);
    if (ticker === '--' || !/^[A-Z][A-Z0-9.\-]{0,9}$/.test(ticker)) ticker = null;
    if (!ticker && /^(Stock|Stock Option)$/.test(assetType)) ticker = (/^([A-Z][A-Z0-9.]{0,6}) - /.exec(assetMain) || [])[1] || null;
    const typeRaw = text(tds[6]);
    transactions.push({
      n: Number(text(tds[0])) || null, date: usDate(tds[1]), owner: text(tds[2]), ticker,
      asset: assetMain.replace(/^[A-Z][A-Z0-9.]{0,6} - /, ticker ? '' : '$&').trim() || assetMain,
      assetType, typeRaw, ...amountRange(tds[7]),
    });
  }
  return { title: h1, filer, filedDate: filed, amendment: /amendment/i.test(h1), transactions };
}

const daysBetween = (a, b) => (a && b ? Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000) : null);
// Nom d'usage tel que déposé (« Mr. Thomas H Tuberville (Tuberville, Tommy) » -> « Tommy Tuberville »).
export function senatorName(filerText, meta = {}) {
  const usual = /\(([^,()]+),\s*([^()]+)\)\s*$/.exec(filerText || '');
  if (usual) return `${usual[2].trim()} ${usual[1].trim()}`.replace(/\s+/g, ' ');
  return [meta.first, meta.last].filter(Boolean).join(' ').trim() || 'Sénateur';
}

// Lignes publiées, au même format que celles de la Chambre (lib/congres.mjs).
export function senatRows(doc, { id, url, receivedDate, first, last }) {
  const filingDate = receivedDate || doc.filedDate;
  const name = senatorName(doc.filer, { first, last });
  return doc.transactions.map((t, i) => {
    const kind = TYPES[t.typeRaw] || { type: t.typeRaw, direction: 'autre', label: t.typeRaw };
    const owner = Object.hasOwn(OWNERS, t.owner) ? OWNERS[t.owner] : t.owner || null;
    const delai = daysBetween(t.date, filingDate);
    return {
      id: `senate:${id}:${t.n ?? i}`,
      source: 'senate',
      docId: `senate:${id}`,
      url,
      filingDate,
      member: { name, stateDst: null, chambre: 'Sénat' },
      owner,
      ownerLabel: owner === 'SP' ? 'conjoint' : owner === 'JT' ? 'détention commune' : owner === 'DC' ? 'enfant à charge' : owner ? owner : 'l’élu',
      asset: t.asset,
      ticker: t.ticker,
      assetType: t.assetType,
      assetLabel: ASSET_TYPES[t.assetType] || null,
      type: kind.type,
      direction: kind.direction,
      typeLabel: kind.label,
      date: t.date,
      notificationDate: null,
      montantMin: t.min,
      montantMax: t.max,
      montantPlus: !!t.plus,
      delaiJours: delai,
      tardive: delai !== null && delai > 45,
      statut: doc.amendment ? 'rectificatif' : null,
    };
  });
}

// Session : page d'accord, acceptation des conditions, puis jeton CSRF de session pour la recherche.
export async function openSession(client) {
  const jar = new CookieJar();
  const home = await client.send(`${SENAT}/search/home/`, { allowRedirect: true });
  jar.store(home.cookies);
  const token = agreementToken(home.body.toString('utf8'));
  const agreed = await client.send(`${SENAT}/search/home/`, {
    method: 'POST', allowRedirect: true,
    body: new URLSearchParams({ prohibition_agreement: '1', csrfmiddlewaretoken: token }).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: `${SENAT}/search/home/`, Cookie: jar.header() },
  });
  jar.store(agreed.cookies);
  if (agreed.status !== 302 || !/\/search\/$/.test(agreed.location || '') || !jar.get('sessionid')) {
    throw new Error('accord du Sénat refusé (statut ' + agreed.status + ')');
  }
  return jar;
}

// PTR reçus depuis une date (ISO), par pages de 100.
export async function listReports(client, jar, { since, maxPages = 5 } = {}) {
  const reports = [];
  for (let page = 0; page < maxPages; page++) {
    const res = await client.send(`${SENAT}/search/report/data/`, {
      method: 'POST', accept: 'application/json',
      body: new URLSearchParams({
        start: String(page * 100), length: '100', report_types: PTR_TYPE, filer_types: '[]',
        submitted_start_date: `${usDateOut(since)} 00:00:00`, submitted_end_date: '', candidate_state: '',
        senator_state: '', office_id: '', first_name: '', last_name: '', csrfmiddlewaretoken: jar.get('csrftoken'),
      }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: `${SENAT}/search/`, 'X-CSRFToken': jar.get('csrftoken'), Cookie: jar.header() },
    });
    jar.store(res.cookies);
    const { total, reports: batch } = parseReportList(res.body.toString('utf8'));
    reports.push(...batch);
    if (reports.length >= total || batch.length < 100) break;
  }
  return reports;
}

export async function fetchReport(client, jar, report) {
  const res = await client.send(reportURL(report.kind, report.id), { headers: { Referer: `${SENAT}/search/`, Cookie: jar.header() } });
  jar.store(res.cookies);
  return res.body.toString('utf8');
}

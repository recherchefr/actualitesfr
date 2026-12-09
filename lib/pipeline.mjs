// Orchestration d'une collecte : identité (GLEIF, hebdomadaire), documents officiels (SEC),
// couverture médiatique (GDELT), X en option sous budget. Chaque source a son coupe-circuit :
// une limite de débit ou trois erreurs consécutives suspendent la source jusqu'à la prochaine exécution.
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from './net.mjs';
import { gdeltArticles, gdeltVolume, gleifCandidates, secFilings, text } from './parse.mjs';
import { containsKey, resolveLEI, slugify } from './identity.mjs';
import { coverageSignal } from './signals.mjs';
import { loadState, mergeRecords, pruneState, writeAtomic } from './store.mjs';
import { atomFeed, buildView, bulletinHTML, bulletinMarkdown } from './render.mjs';
import { monthLedger, xAllowance, xConfig, xPosts, xSearchURL } from './x.mjs';
import { OWNERSHIP_FORMS, extractOwnershipXML, insiderRows, insidersView, normalizeInsiderRow, parseOwnershipXML } from './form4.mjs';
import { dailyIndexURL, filingIndexURL, parseFormIndex, previousBusinessDays, submissionURL } from './edgar-index.mjs';
import { currentFeedURL, parseCurrentFeed } from './edgar-current.mjs';
import { amfRows, documentURL as amfDocumentURL, listURL as amfListURL, parseDeclarationText, parseList as parseAmfList } from './amf.mjs';
import { pdfToText } from './pdf.mjs';
import { letterData, letterWindow, parisClock } from './pages.mjs';
import { appendJournal, journalEntries } from './journal.mjs';
import { congresRows, congresView, indexZipURL, parseIndexXML, parsePTRText, ptrURL } from './congres.mjs';

export { congresView };
import { zipEntry } from './zip.mjs';
import { fetchReport, listReports, openSession, parsePTRHtml, reportURL, senatRows } from './senat.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(HERE, '..');
// Compatibilité : anciens noms des chemins (projet issu du dossier intelligence/ d'actualites-milliards).
export const INTEL_DIR = ROOT_DIR;
export const REPO_DIR = ROOT_DIR;
// Données publiées par la collecte sur la branche « donnees » ; site de prévisualisation sur GitHub Pages
// tant que actualites.fr sert l'ancien site.
export const PUBLIC_BASE = 'https://raw.githubusercontent.com/recherchefr/actualitesfr/donnees/public/';
export const SITE_URL = 'https://recherchefr.github.io/actualitesfr/radar/';

const MINUTE = 60_000;
const DAY = 86_400_000;
const CORE_SOURCES = ['gdelt', 'sec', 'gleif', 'amf', 'house', 'senate'];

export const validSecUserAgent = ua =>
  typeof ua === 'string' && /^[^\r\n]{5,200}$/.test(ua) && /[^\s@]+@[^\s@]+\.[^\s@]+/.test(ua);

export async function loadBillionaires(file) {
  const index = {};
  for (const line of (await readFile(file, 'utf8')).trim().split('\n')) {
    const [rank, name, netWorth] = line.split('|');
    if (!name) continue;
    index[name] = {
      name: name.replace(/ & family$/, '').replace('Francoise', 'Françoise'),
      slug: slugify(name),
      rank: Number(rank),
      netWorthUsdBn: Number(netWorth),
      ranking: 'Forbes, World’s Billionaires 2026, données au 1er mars 2026',
      url: 'https://actualites.fr/milliardaires/' + slugify(name) + '/',
    };
  }
  return index;
}

const boundedInt = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const newTally = () => ({ ok: 0, errors: 0, skipped: 0, streak: 0, open: false, lastError: null, disabled: false });

function markCompanyHealth(state, key, nowIso, error) {
  const entry = (state.sourceHealth[key] ||= {});
  entry.lastAttempt = nowIso;
  if (!error) {
    entry.lastSuccess = nowIso;
    entry.consecutiveErrors = 0;
    delete entry.lastError;
  } else {
    entry.consecutiveErrors = (entry.consecutiveErrors || 0) + 1;
    entry.lastError = error;
  }
}

export async function runCollection({
  stateDir,
  nowIso = new Date().toISOString(),
  env = process.env,
  client,
  log = () => {},
  portfolioFile = path.join(ROOT_DIR, 'config/portfolio.json'),
}) {
  const started = Date.now();
  const now = Date.parse(nowIso);
  const portfolio = JSON.parse(await readFile(portfolioFile, 'utf8'));
  const sources = JSON.parse(await readFile(path.join(ROOT_DIR, 'config/sources.json'), 'utf8')).sources;
  const billionaires = await loadBillionaires(path.join(ROOT_DIR, 'data/forbes2026-top200.psv'));
  // Fortunes suivies (config/milliardaires.json) : déclarations de ces personnes et de leurs groupes cotés gardées
  // 400 jours, toutes natures confondues (donations, conversions comprises), comme le portefeuille.
  const billionaireLinks = JSON.parse(await readFile(path.join(ROOT_DIR, 'config/milliardaires.json'), 'utf8'));
  const billionaireOwners = new Set(Object.values(billionaireLinks.sec || {}).flat().map(e => e.cik));
  const billionaireIssuers = new Set((billionaireLinks.groupes || []).map(g => g.cik).filter(Boolean));
  const stateFile = path.join(stateDir, 'state', 'records.json');
  const publicDir = path.join(stateDir, 'public');
  const state = await loadState(stateFile);
  // Requalification des lignes déjà stockées quand les règles de lecture évoluent (idempotent) ; lignes du marché
  // rattachées après coup à une fortune suivie : conservées comme elle.
  for (const row of Object.values(state.insiders || {})) {
    normalizeInsiderRow(row);
    if (row.scope === 'marche' && row.source !== 'amf' && (billionaireIssuers.has(row.issuer?.cik)
      || (row.owners || []).some(o => billionaireOwners.has(o.cik)))) row.scope = 'milliardaire';
  }
  const secUA = validSecUserAgent(env.SEC_USER_AGENT) ? env.SEC_USER_AGENT : null;
  client ||= createClient({
    userAgent: 'ActualitesFrIntelligence/1.0 (+https://actualites.fr/)',
    // SEC : accès équitable (10 requêtes par seconde au plus) ; on reste à 4 par seconde et par hôte.
    minIntervalMs: { 'api.gdeltproject.org': 6000, 'data.sec.gov': 250, 'www.sec.gov': 250, 'bdif.amf-france.org': 1000, 'disclosures-clerk.house.gov': 1000, 'efdsearch.senate.gov': 1500, 'api.gleif.org': 1100, 'api.x.com': 1100 },
  });

  const tally = { gdelt: newTally(), sec: newTally(), gleif: newTally(), amf: newTally(), house: newTally(), senate: newTally(), x: newTally() };
  if (!secUA) tally.sec.disabled = true;
  const added = { media: [], filings: [], social: [], insiders: [] };
  const ownershipQueue = [];
  const issues = [];

  async function call(sourceId, task) {
    const t = tally[sourceId];
    if (t.open) { t.skipped++; return { skipped: true }; }
    try {
      const value = await task();
      t.ok++;
      t.streak = 0;
      return { value };
    } catch (error) {
      t.errors++;
      t.streak++;
      t.lastError = (error.code ? error.code + ': ' : '') + String(error.message || error).slice(0, 160);
      if (error.code === 'http_429' || error.code === 'http_403' || t.streak >= 3) t.open = true;
      return { error: t.lastError };
    }
  }

  for (const company of portfolio.companies) {
    const identity = (state.identities[company.id] ||= {});

    // 1. Identité juridique (GLEIF), rafraîchie chaque semaine.
    if (!identity.lei?.checkedAt || now - (Date.parse(identity.lei.checkedAt) || 0) > 7 * DAY) {
      const url = new URL('https://api.gleif.org/api/v1/lei-records');
      url.searchParams.set('filter[fulltext]', company.legalName);
      url.searchParams.set('filter[entity.legalAddress.country]', company.country);
      url.searchParams.set('page[size]', '20');
      const result = await call('gleif', async () =>
        gleifCandidates(await client.getJSON(url.href, { headers: { Accept: 'application/vnd.api+json' } })));
      if (result.value) {
        const resolved = resolveLEI(result.value, company);
        identity.lei = resolved.status === 'verified'
          ? { status: 'verified', lei: resolved.record.lei, legalName: resolved.record.legalName, country: resolved.record.country,
              registrationStatus: resolved.record.registrationStatus, url: resolved.record.url, checkedAt: nowIso }
          : { status: resolved.status, candidates: resolved.candidates, checkedAt: nowIso };
        if (resolved.status !== 'verified') issues.push(`GLEIF ${company.id}: ${resolved.status}`);
      } else if (result.error && !identity.lei) {
        identity.lei = { status: 'erreur', error: result.error };
      }
    }

    // 2. Documents officiels (SEC EDGAR), seulement avec un User-Agent identifié.
    if (company.cik) {
      if (!secUA) {
        tally.sec.disabled = true;
        identity.sec = { status: 'desactive', cik: company.cik, reason: 'SEC_USER_AGENT absent ou sans contact' };
      } else {
        const result = await call('sec', async () => {
          const body = await client.getJSON(`https://data.sec.gov/submissions/CIK${company.cik}.json`, { headers: { 'User-Agent': secUA } });
          if (!containsKey(company.secKey, body?.name)) return { mismatch: text(body?.name) };
          return { body, rows: secFilings(body, company.cik).map(row => ({ ...row, companies: [company.id] })) };
        });
        if (result.value?.mismatch !== undefined) {
          identity.sec = { status: 'discordance', cik: company.cik, name: result.value.mismatch, checkedAt: nowIso };
          issues.push(`SEC ${company.id}: nom déclaré « ${result.value.mismatch} » non conforme`);
        } else if (result.value) {
          const { body, rows } = result.value;
          added.filings.push(...mergeRecords(state.filings, rows, nowIso));
          for (const row of rows) {
            const known = state.insiderDocs[row.accession];
            if (OWNERSHIP_FORMS.has(row.form) && row.xmlUrl && !(known?.status === 'ok' || (known?.attempts || 0) >= 3)) ownershipQueue.push(row);
          }
          identity.sec = {
            status: 'verified', cik: company.cik, name: text(body.name),
            tickers: (body.tickers || []).filter(t => typeof t === 'string').slice(0, 5),
            exchanges: (body.exchanges || []).filter(t => typeof t === 'string').slice(0, 5),
            url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=' + company.cik,
            checkedAt: nowIso,
          };
          markCompanyHealth(state, 'sec:' + company.id, nowIso);
        } else if (result.error) {
          markCompanyHealth(state, 'sec:' + company.id, nowIso, result.error);
        }
      }
    }
  }

  // 3 et 4. Couverture médiatique (métadonnées GDELT) : articles des dernières 24 h, volume sur 7 jours (toutes les 6 h).
  //    L'API DOC de GDELT limite fortement les adresses partagées (constaté depuis GitHub Actions : 429 dès le
  //    deuxième appel). D'où : un budget d'appels par exécution (GDELT_MAX_CALLS, 8 par défaut), les sociétés servies
  //    de la plus anciennement mise à jour à la plus récente, et une pause après un 429 (GDELT_PAUSE_MIN, 180 min).
  const cooldowns = (state.cooldowns ||= {});
  if (cooldowns.gdelt && Date.parse(cooldowns.gdelt) > now) {
    tally.gdelt.open = true;
    tally.gdelt.pausedUntil = cooldowns.gdelt;
  } else {
    delete cooldowns.gdelt;
  }
  let gdeltCalls = boundedInt(env.GDELT_MAX_CALLS, 8, 0, 200);
  const gdeltOrder = portfolio.companies
    .map((company, index) => ({ company, index, last: state.sourceHealth['gdelt:' + company.id]?.lastSuccess || '' }))
    .sort((a, b) => a.last.localeCompare(b.last) || a.index - b.index)
    .map(item => item.company);
  for (const company of gdeltOrder) {
    if (gdeltCalls <= 0 || tally.gdelt.open) break;
    const articlesURL = new URL('https://api.gdeltproject.org/api/v2/doc/doc');
    for (const [key, value] of Object.entries({ query: company.gdeltQuery, mode: 'artlist', format: 'json', maxrecords: '75', timespan: '24h', sort: 'datedesc' })) {
      articlesURL.searchParams.set(key, value);
    }
    gdeltCalls--;
    const articles = await call('gdelt', async () => gdeltArticles(await client.getJSON(articlesURL.href), { companyId: company.id }));
    if (articles.value) {
      added.media.push(...mergeRecords(state.media, articles.value, nowIso));
      markCompanyHealth(state, 'gdelt:' + company.id, nowIso);
    } else if (articles.error) {
      markCompanyHealth(state, 'gdelt:' + company.id, nowIso, articles.error);
    }

    const volume = state.volumes[company.id];
    if (articles.value && gdeltCalls > 0 && (!volume?.checkedAt || now - Date.parse(volume.checkedAt) > 6 * 60 * MINUTE)) {
      const volumeURL = new URL(articlesURL);
      volumeURL.searchParams.set('mode', 'timelinevolraw');
      volumeURL.searchParams.set('timespan', '7d');
      volumeURL.searchParams.delete('maxrecords');
      volumeURL.searchParams.delete('sort');
      gdeltCalls--;
      const series = await call('gdelt', async () => gdeltVolume(await client.getJSON(volumeURL.href)));
      if (series.value) state.volumes[company.id] = { ...coverageSignal(series.value, now), checkedAt: nowIso };
    }
    log(`${company.id}: gdelt ${articles.value ? articles.value.length : 'erreur'}`);
  }
  if (tally.gdelt.lastError?.startsWith('http_429') && !tally.gdelt.pausedUntil) {
    const pause = boundedInt(env.GDELT_PAUSE_MIN, 180, 0, 24 * 60) * MINUTE;
    if (pause > 0) {
      cooldowns.gdelt = new Date(now + pause).toISOString();
      tally.gdelt.pausedUntil = cooldowns.gdelt;
      issues.push('GDELT : trop de requêtes (429), pause jusqu’à ' + cooldowns.gdelt);
    }
  }

  // 5. Dirigeants (Form 4) : documents du portefeuille (les plus récents d'abord), puis le marché américain :
  //    flux « derniers dépôts » de la SEC (au fil de l'eau) et index quotidien (rattrapage, publié avec retard).
  //    Plafond de documents par exécution (INSIDER_MAX_DOCS, 300 par défaut). Hors portefeuille, seuls les achats
  //    et ventes (codes P et S) sont conservés, sur une fenêtre courte.
  if (secUA) {
    const headers = { 'User-Agent': secUA };
    const portfolioByCik = new Map(portfolio.companies.filter(c => c.cik).map(c => [c.cik, c.id]));
    let budget = boundedInt(env.INSIDER_MAX_DOCS, 300, 0, 2000);
    const settled = accession => {
      const known = state.insiderDocs[accession];
      return known?.status === 'ok' || (known?.attempts || 0) >= 3;
    };
    const failed = (accession, scope, error, retry) => {
      const doc = (state.insiderDocs[accession] ||= { status: 'erreur', scope, at: nowIso, attempts: 0 });
      doc.attempts = retry ? (doc.attempts || 0) + 1 : 3;
      doc.error = String(error).slice(0, 160);
      doc.at = nowIso;
    };
    const keep = (doc, meta) => {
      const companyId = portfolioByCik.get(doc.issuer.cik);
      const linked = billionaireIssuers.has(doc.issuer.cik) || (doc.owners || []).some(o => billionaireOwners.has(o.cik));
      const scope = companyId ? 'portefeuille' : linked ? 'milliardaire' : 'marche';
      let rows = insiderRows(doc, { ...meta, scope, companies: companyId ? [companyId] : [] });
      if (scope === 'marche') {
        rows = rows.filter(r => r.direction !== 'autre')
          .map(r => ({ ...r, notes: r.notes.slice(0, 3).map(n => ({ id: n.id, text: n.text.slice(0, 400) })) }));
      }
      added.insiders.push(...mergeRecords(state.insiders, rows, nowIso));
      state.insiderDocs[meta.accession] = { status: 'ok', scope, at: nowIso, transactions: rows.length };
    };
    // Un document absent (index pas encore publié) répond 403 ou 404 chez la SEC : ce n'est pas une panne.
    const optional = async url => {
      try {
        return await client.getText(url, { headers });
      } catch (error) {
        if (error.code === 'http_403' || error.code === 'http_404') return null;
        throw error;
      }
    };

    ownershipQueue.sort((a, b) => (b.acceptedAt || b.filingDate || '').localeCompare(a.acceptedAt || a.filingDate || ''));
    for (const row of ownershipQueue) {
      if (budget <= 0 || tally.sec.open) break;
      if (settled(row.accession)) continue;
      budget--;
      const fetched = await call('sec', () => client.getText(row.xmlUrl, { headers }));
      if (fetched.error) { failed(row.accession, 'portefeuille', fetched.error, true); continue; }
      if (!fetched.value) continue;
      try {
        keep(parseOwnershipXML(fetched.value), { accession: row.accession, filingDate: row.filingDate, acceptedAt: row.acceptedAt, url: row.url });
      } catch (error) {
        failed(row.accession, 'portefeuille', 'analyse : ' + error.message, false);
      }
    }

    if (env.INSIDER_MARKET !== '0') {
      // a) Flux au fil de l'eau : pages de 100 entrées jusqu'au dernier dépôt déjà vu (5 pages au plus).
      const feed = (state.insiderFeed ||= { pending: [], lastUpdated: null });
      let newest = feed.lastUpdated;
      for (let page = 0; page < 5 && !tally.sec.open; page++) {
        const fetched = await call('sec', () => client.getText(currentFeedURL({ start: page * 100 }), { headers }));
        if (typeof fetched.value !== 'string') break;
        let entries;
        try {
          entries = parseCurrentFeed(fetched.value);
        } catch (error) {
          issues.push('Flux SEC : ' + error.message);
          break;
        }
        let reachedKnown = false;
        for (const entry of entries) {
          if (!newest || Date.parse(entry.updated) > Date.parse(newest)) newest = entry.updated;
          if (feed.lastUpdated && Date.parse(entry.updated) <= Date.parse(feed.lastUpdated)) { reachedKnown = true; continue; }
          if (!settled(entry.accession) && !feed.pending.includes(entry.path)) feed.pending.push(entry.path);
        }
        if (reachedKnown || entries.length < 40) break;
      }
      feed.lastUpdated = newest;
      feed.pending = feed.pending.slice(0, 3000);

      // b) Index quotidiens des 5 derniers jours ouvrés (rattrapage de ce que le flux n'a pas couvert).
      for (const day of previousBusinessDays(nowIso, 5)) {
        const entry = state.insiderIndex[day];
        if (entry?.status === 'ok') continue;
        if (entry?.checkedAt && now - Date.parse(entry.checkedAt) < 3 * 60 * MINUTE) continue;
        if (tally.sec.open) break;
        const fetched = await call('sec', () => optional(dailyIndexURL(day)));
        if (fetched.value === null) {
          state.insiderIndex[day] = { status: 'absent', checkedAt: nowIso };
        } else if (typeof fetched.value === 'string') {
          try {
            const entries = parseFormIndex(fetched.value);
            state.insiderIndex[day] = { status: 'ok', checkedAt: nowIso, documents: entries.length,
              pending: entries.filter(e => !settled(e.accession)).map(e => e.path) };
          } catch (error) {
            state.insiderIndex[day] = { status: 'erreur', checkedAt: nowIso, error: error.message };
            issues.push(`Index EDGAR ${day} : ${error.message}`);
          }
        }
      }

      // c) Lecture des dépôts en attente : flux d'abord (fraîcheur), puis index (du plus ancien au plus récent).
      const queues = [['flux', feed], ...Object.entries(state.insiderIndex).sort()];
      for (const [label, entry] of queues) {
        const retry = []; // un échec réseau est retenté à l'exécution suivante, pas dans la même
        while (entry.pending?.length && budget > 0 && !tally.sec.open) {
          const filePath = entry.pending.shift();
          const accession = /(\d{10}-\d{2}-\d{6})\.txt$/.exec(filePath)?.[1];
          if (!accession || settled(accession)) continue;
          budget--;
          const fetched = await call('sec', () => client.getText(submissionURL(filePath), { headers }));
          if (fetched.error) {
            failed(accession, 'marche', fetched.error, true);
            if ((state.insiderDocs[accession].attempts || 0) < 3) retry.push(filePath);
            continue;
          }
          if (!fetched.value) { entry.pending.unshift(filePath); break; }
          try {
            const { header, xml } = extractOwnershipXML(fetched.value);
            keep(parseOwnershipXML(xml), { accession, filingDate: header.filedAsOf || (label === 'flux' ? null : label), url: filingIndexURL(filePath) });
          } catch (error) {
            failed(accession, 'marche', 'analyse : ' + error.message, false);
          }
        }
        if (retry.length) entry.pending = [...(entry.pending || []), ...retry];
        if (label !== 'flux') {
          if (entry.pending && !entry.pending.length) { delete entry.pending; entry.completedAt = nowIso; }
          state.insiderIndex[label] = entry;
        }
      }
    }
  }

  // 6. Déclarations des dirigeants publiées par l'AMF (France) : liste BDIF, puis PDF des déclarations nouvelles,
  //    converties par pdftotext. Plafond par exécution (AMF_MAX_DOCS, 60 par défaut) ; désactivable (AMF=0).
  if (env.AMF === '0') {
    tally.amf.disabled = true;
  } else {
    const docs = (state.amfDocs ||= {});
    const list = await call('amf', () => client.getJSON(amfListURL({ size: 100 })));
    let entries = [];
    if (list.value) {
      try { entries = parseAmfList(list.value); } catch (error) { issues.push('Liste BDIF : ' + error.message); }
    }
    const byLei = new Map(portfolio.companies.map(c => [state.identities[c.id]?.lei?.lei, c.id]).filter(([lei]) => lei));
    let budget = boundedInt(env.AMF_MAX_DOCS, 60, 0, 300);
    for (const item of entries) {
      const known = docs[item.numero];
      if (known?.status === 'ok' || (known?.attempts || 0) >= 3) continue;
      if (budget <= 0 || tally.amf.open) break;
      budget--;
      const fetched = await call('amf', () => client.getBuffer(amfDocumentURL(item.path), { accept: 'application/pdf' }));
      if (fetched.error) {
        docs[item.numero] = { status: 'erreur', at: nowIso, attempts: (known?.attempts || 0) + 1, error: fetched.error };
        continue;
      }
      if (!fetched.value) break;
      try {
        const doc = parseDeclarationText(await pdfToText(fetched.value));
        const companyId = doc.lei ? byLei.get(doc.lei) : null;
        const rows = amfRows(doc, { url: amfDocumentURL(item.path), publishedAt: item.publishedAt,
          scope: companyId ? 'portefeuille' : 'marche', companies: companyId ? [companyId] : [] });
        added.insiders.push(...mergeRecords(state.insiders, rows, nowIso));
        docs[item.numero] = { status: 'ok', at: nowIso, transactions: rows.length };
      } catch (error) {
        if (/pdftotext absent/.test(error.message)) {
          issues.push('AMF : pdftotext absent, conversion des déclarations impossible');
          tally.amf.open = true;
          break;
        }
        docs[item.numero] = { status: 'erreur', at: nowIso, attempts: 3, error: 'analyse : ' + error.message };
      }
    }
  }

  // 6 bis. Élus américains : rapports de transactions (PTR) de la Chambre des représentants (STOCK Act). Index annuel
  //    relu toutes les 6 h, puis les PTR déposés depuis 60 jours, convertis par pdftotext en conservant les colonnes.
  //    Plafond par exécution (CONGRES_MAX_DOCS, 25 par défaut) ; désactivable (CONGRES=0). Usage : information du
  //    grand public uniquement (5 U.S.C. § 13107(c)).
  if (env.CONGRES === '0') {
    tally.house.disabled = true;
  } else {
    const docs = (state.congresDocs ||= {});
    const index = (state.congresIndex ||= {});
    const congres = (state.congres ||= {});
    const year = new Date(now).getUTCFullYear();
    const years = new Date(now).getUTCMonth() === 0 ? [year - 1, year] : [year];
    for (const y of years) {
      if (index[y]?.checkedAt && now - Date.parse(index[y].checkedAt) < 6 * 60 * MINUTE) continue;
      const zip = await call('house', () => client.getBuffer(indexZipURL(y), { accept: 'application/zip' }));
      if (!zip.value) continue;
      try {
        const items = parseIndexXML(zipEntry(zip.value, `${y}FD.xml`).toString('utf8'))
          .filter(i => i.filingDate && now - Date.parse(i.filingDate + 'T00:00:00Z') <= 60 * 24 * 60 * MINUTE)
          .map(({ docId, year: yy, filingDate, first, last, stateDst }) => ({ docId, year: yy, filingDate, first, last, stateDst }));
        index[y] = { checkedAt: nowIso, items };
      } catch (error) { issues.push(`Index ${y} de la Chambre : ${error.message}`); }
    }
    const queue = Object.values(index).flatMap(e => e.items || [])
      .filter(i => { const d = docs[i.docId]; return !d || (d.status === 'erreur' && (d.attempts || 0) < 3); })
      .sort((a, b) => b.filingDate.localeCompare(a.filingDate) || b.docId.localeCompare(a.docId));
    let budget = boundedInt(env.CONGRES_MAX_DOCS, 25, 0, 200);
    for (const item of queue) {
      if (budget <= 0 || tally.house.open) break;
      budget--;
      const url = ptrURL(item.year, item.docId);
      const fetched = await call('house', () => client.getBuffer(url, { accept: 'application/pdf' }));
      if (fetched.error) { docs[item.docId] = { status: 'erreur', at: nowIso, attempts: (docs[item.docId]?.attempts || 0) + 1, error: fetched.error }; continue; }
      if (!fetched.value) break;
      try {
        const text = await pdfToText(fetched.value, { layout: true });
        const doc = parsePTRText(text);
        if (!doc.transactions.length) {
          // Rapport déposé sur papier (image) ou sans opération lisible : signalé, jamais deviné.
          docs[item.docId] = { status: text.trim().length < 80 ? 'illisible' : 'vide', at: nowIso, url, filingDate: item.filingDate,
            member: `${item.first} ${item.last}`.trim(), stateDst: item.stateDst };
          continue;
        }
        const rows = congresRows(doc, { docId: item.docId, year: item.year, filingDate: item.filingDate, url, member: item });
        mergeRecords(congres, rows, nowIso);
        docs[item.docId] = { status: 'ok', at: nowIso, transactions: rows.length };
      } catch (error) {
        if (/pdftotext absent/.test(error.message)) { issues.push('Chambre : pdftotext absent'); tally.house.open = true; break; }
        docs[item.docId] = { status: 'erreur', at: nowIso, attempts: 3, error: 'analyse : ' + error.message };
      }
    }
  }

  // 6 ter. Élus du Sénat : site eFD, accès après acceptation des conditions d'utilisation (accord du porteur du
  //    projet, 9 décembre 2026). Liste des PTR reçus depuis 60 jours, puis rapports électroniques non encore lus,
  //    20 au plus par passage (SENAT_MAX_DOCS) ; rapports papier signalés. Désactivable (SENAT=0).
  //    Usage : information du grand public uniquement (5 U.S.C. § 13107(c)).
  if (env.SENAT === '0') {
    tally.senate.disabled = true;
  } else {
    const docs = (state.congresDocs ||= {});
    const congres = (state.congres ||= {});
    const since = new Date(now - 60 * DAY).toISOString().slice(0, 10);
    const session = await call('senate', () => openSession(client));
    const listed = session.value ? await call('senate', () => listReports(client, session.value, { since })) : {};
    if (listed.value) {
      for (const r of listed.value.filter(r => r.kind === 'paper')) {
        if (!docs['senate:' + r.id]) docs['senate:' + r.id] = { status: 'illisible', at: nowIso, url: reportURL('paper', r.id), filingDate: r.receivedDate, member: `${r.first} ${r.last}`.trim(), stateDst: null, chambre: 'Sénat' };
      }
      const queue = listed.value.filter(r => r.kind === 'ptr' && (() => { const d = docs['senate:' + r.id]; return !d || (d.status === 'erreur' && (d.attempts || 0) < 3); })())
        .sort((a, b) => (b.receivedDate || '').localeCompare(a.receivedDate || ''));
      let budget = boundedInt(env.SENAT_MAX_DOCS, 20, 0, 200);
      for (const r of queue) {
        if (budget <= 0 || tally.senate.open) break;
        budget--;
        const key = 'senate:' + r.id;
        const fetched = await call('senate', () => fetchReport(client, session.value, r));
        if (fetched.error) { docs[key] = { status: 'erreur', at: nowIso, attempts: (docs[key]?.attempts || 0) + 1, error: fetched.error }; continue; }
        if (!fetched.value) break;
        try {
          const doc = parsePTRHtml(fetched.value);
          const rows = senatRows(doc, { id: r.id, url: reportURL('ptr', r.id), receivedDate: r.receivedDate, first: r.first, last: r.last });
          if (rows.length) mergeRecords(congres, rows, nowIso);
          docs[key] = { status: rows.length ? 'ok' : 'vide', at: nowIso, transactions: rows.length };
        } catch (error) {
          docs[key] = { status: 'erreur', at: nowIso, attempts: 3, error: 'analyse : ' + error.message };
        }
      }
    }
  }

  // 7. X, optionnel : uniquement sur les entreprises en hausse ou pic, dans la limite du budget.
  const x = xConfig(env);
  if (!x.enabled) {
    tally.x.disabled = true;
  } else {
    const ledger = monthLedger(state, nowIso);
    const targets = portfolio.companies
      .filter(c => c.xQuery && ['pic', 'hausse'].includes(state.volumes[c.id]?.signal))
      .sort((a, b) => (state.volumes[b.id].ratio || 0) - (state.volumes[a.id].ratio || 0));
    for (const company of targets) {
      if (xAllowance(x, ledger) < 10) break;
      ledger.requests++;
      const result = await call('x', async () =>
        xPosts(await client.getJSON(xSearchURL(company.xQuery, 10), { headers: { Authorization: 'Bearer ' + x.token } }), { companyId: company.id }));
      if (result.value) {
        ledger.posts += result.value.length;
        ledger.estimatedSpendUsd = Math.round(ledger.posts * x.pricePerPostUsd * 10000) / 10000;
        added.social.push(...mergeRecords(state.social, result.value, nowIso));
      }
    }
  }

  pruneState(state, now);

  const anyOk = CORE_SOURCES.some(id => tally[id].ok > 0);
  const sourcesSummary = {};
  for (const [id, t] of Object.entries(tally)) {
    const previous = state.sourceHealth[id] || {};
    const status = t.disabled && t.ok === 0 && t.errors === 0 ? 'desactive'
      : t.pausedUntil && t.ok === 0 && t.errors === 0 ? 'pause'
      : t.errors === 0 && t.ok > 0 ? 'ok'
      : t.ok > 0 ? 'partiel'
      : t.errors > 0 ? 'erreur' : 'inactif';
    state.sourceHealth[id] = {
      status, ok: t.ok, errors: t.errors, skipped: t.skipped, lastError: t.lastError ?? (t.pausedUntil ? previous.lastError || null : null),
      lastAttempt: nowIso, lastSuccess: t.ok > 0 ? nowIso : previous.lastSuccess || null,
      ...(t.pausedUntil ? { pausedUntil: t.pausedUntil } : {}),
    };
    sourcesSummary[id] = { status, ok: t.ok, errors: t.errors, skipped: t.skipped, ...(t.pausedUntil ? { pausedUntil: t.pausedUntil } : {}) };
  }
  const summary = {
    at: nowIso,
    ok: anyOk,
    durationMs: Date.now() - started,
    requests: client.stats?.requests ?? null,
    bytes: client.stats?.bytes ?? null,
    sources: sourcesSummary,
    added: { media: added.media.length, filings: added.filings.length, social: added.social.length, insiders: added.insiders.length },
    issues: issues.slice(0, 20),
  };
  state.runs.push(summary);
  // Journal d'analyse : un verdict par document lu dans ce passage (voir lib/journal.mjs). Premier passage avec
  // journal vide : reconstitué à partir des opérations lues dans les dernières 24 h, à leur heure réelle de lecture.
  if (!state.journal?.length) {
    const byTime = new Map();
    for (const r of Object.values(state.insiders)) {
      if (!r.firstSeen || now - Date.parse(r.firstSeen) > 24 * 60 * MINUTE) continue;
      if (!byTime.has(r.firstSeen)) byTime.set(r.firstSeen, []);
      byTime.get(r.firstSeen).push(r);
    }
    state.journal = [...byTime.keys()].sort().reverse().flatMap(at => journalEntries(byTime.get(at), { at })).slice(0, 300);
  }
  state.journal = appendJournal(state.journal, journalEntries(added.insiders.map(id => state.insiders[id]).filter(Boolean), { at: nowIso }), { nowMs: now });

  await writeAtomic(stateFile, JSON.stringify(state));
  const aggregateHealth = Object.fromEntries(Object.keys(tally).map(id => [id, state.sourceHealth[id]]));
  await writeAtomic(path.join(publicDir, 'status.json'), {
    lastAttempt: nowIso, ok: anyOk, sources: aggregateHealth, xLedger: state.xLedger || null, recentRuns: state.runs.slice(-24),
  });
  if (anyOk) {
    const view = buildView({ state, portfolio, billionaires, sources, nowIso, run: summary });
    view.sourceHealth = aggregateHealth;
    view.insiders = insidersView(state, { nowMs: now, portfolio });
    await writeAtomic(path.join(publicDir, 'latest.json'), JSON.stringify(view));
    await writeAtomic(path.join(publicDir, 'bulletin.html'), bulletinHTML(view));
    await writeAtomic(path.join(publicDir, 'bulletin.md'), bulletinMarkdown(view));
    await writeAtomic(path.join(publicDir, 'alertes.xml'), atomFeed(view, { selfUrl: PUBLIC_BASE + 'alertes.xml', siteUrl: SITE_URL }));
    await writeAtomic(path.join(publicDir, 'dirigeants.json'), JSON.stringify({ generatedAt: nowIso, ...view.insiders }));
    await writeAtomic(path.join(publicDir, 'congres.json'), JSON.stringify(congresView(state, { nowIso })));
    await writeAtomic(path.join(publicDir, 'journal.json'), JSON.stringify({
      generatedAt: nowIso,
      passage: { at: nowIso, sources: sourcesSummary, nouvellesOperations: added.insiders.length },
      entrees: state.journal.slice(0, 120),
    }));
  }

  // Lettre du matin : arrêtée une fois par jour ouvré (heure de Paris), jamais réécrite, au premier passage après
  // 6 h. Si la SEC ou l'AMF n'a pas abouti depuis plus de 6 h, attente jusqu'à 10 h, puis publication avec un
  // avertissement. Désactivable (LETTRE=0).
  let letter = null;
  if (anyOk && env.LETTRE !== '0') {
    const clock = parisClock(nowIso);
    if (letterWindow(clock.date) && clock.hour >= 6) {
      const file = path.join(publicDir, 'lettres', clock.date + '.json');
      const exists = await access(file).then(() => true, () => false);
      if (!exists) {
        const late = ['sec', 'amf'].filter(id => !tally[id].disabled
          && !(Date.parse(state.sourceHealth[id]?.lastSuccess || '') >= now - 6 * 60 * MINUTE));
        if (!late.length || clock.hour >= 10) {
          const sourcesAtFreeze = Object.fromEntries(['sec', 'amf'].map(id => [id, {
            statut: tally[id].disabled ? 'desactive' : state.sourceHealth[id]?.status || null,
            dernierSucces: state.sourceHealth[id]?.lastSuccess || null, enRetard: late.includes(id),
          }]));
          await writeAtomic(file, JSON.stringify(letterData(Object.values(state.insiders), { day: clock.date, nowIso, sources: sourcesAtFreeze })));
          letter = clock.date;
        }
      }
    }
  }
  summary.lettre = letter;
  return { summary, anyOk };
}

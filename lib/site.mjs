// Assemblage du site statique : pages sociétés, dirigeants et lettre (pages.mjs), élus américains (elus.mjs),
// milliardaires (milliardaires.mjs), pages institutionnelles (institution.mjs), et les fichiers JSON compacts
// lus par la home. Sans état de collecte, les pages sont produites vides (états vides explicites), jamais inventées.
import { buildPages } from './pages.mjs';
import { elusData, elusHome, elusPage } from './elus.mjs';
import { loadLinks, milliardairesData, milliardairesHome, milliardairesPage } from './milliardaires.mjs';
import { institutionPages } from './institution.mjs';
import { contactPage } from './contact.mjs';
import { intelligencePage } from './intelligence.mjs';

export function buildSite({ state = {}, letters = [], portfolio, billionaires = {}, forbes = [], linksConfig = {}, sources = {}, status = null, contactEndpoint = null, nowIso }) {
  const { files, dir, stats } = buildPages({ rows: Object.values(state.insiders || {}), letters, portfolio, billionaires, nowIso });
  const tickers = new Map();
  for (const c of dir.companies.values()) if (c.country === 'US' && c.ids.ticker && !tickers.has(c.ids.ticker)) tickers.set(c.ids.ticker, c.slug);

  const elus = elusData(Object.values(state.congres || {}), state.congresDocs || {}, { nowIso });
  files['elus/index.html'] = elusPage(elus, { tickers });
  files['elus/index.json'] = JSON.stringify(elusHome(elus));

  const links = loadLinks(linksConfig);
  const rows = [...dir.companies.values()].flatMap(c => c.rows);
  const md = milliardairesData(rows, { forbes, links, portfolio, dir, nowIso });
  files['milliardaires/index.html'] = milliardairesPage(md, { dir, links });
  files['milliardaires/index.json'] = JSON.stringify(milliardairesHome(md, { dir }));

  Object.assign(files, institutionPages({ sources: (sources.sources || []).filter(s => s.status !== 'disabled'), checkedOn: sources.checkedOn }));
  files['contact/index.html'] = contactPage({ endpoint: contactEndpoint });

  // Couverture réelle au moment du build (état de collecte), pour la page Intelligence Pro.
  const nowMs = Date.parse(nowIso);
  const recent = docs => Object.values(docs || {}).filter(d => d.status === 'ok' && nowMs - Date.parse(d.at || '') <= 30 * 86_400_000).length;
  const couverture = state.insiders ? {
    releve: status?.lastAttempt || nowIso, societes: dir.companies.size, declarants: dir.people.size,
    documentsSec: recent(state.insiderDocs), documentsAmf: recent(state.amfDocs), rapportsElus: elus.rapportsLus, fortunes: md.suivis.size,
  } : { releve: null, fortunes: md.suivis.size };
  files['intelligence/index.html'] = intelligencePage({ couverture, status });
  return { files, stats: { ...stats, elus: elus.recent.length, milliardaires: md.declarations.length } };
}

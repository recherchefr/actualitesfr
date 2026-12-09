// Assemblage du site statique : pages sociétés, dirigeants et lettre (pages.mjs), élus américains (elus.mjs),
// milliardaires (milliardaires.mjs), pages institutionnelles (institution.mjs), et les fichiers JSON compacts
// lus par la home. Sans état de collecte, les pages sont produites vides (états vides explicites), jamais inventées.
import { buildPages } from './pages.mjs';
import { elusData, elusHome, elusPage } from './elus.mjs';
import { loadLinks, milliardairesData, milliardairesHome, milliardairesPage } from './milliardaires.mjs';
import { institutionPages } from './institution.mjs';

export function buildSite({ state = {}, letters = [], portfolio, billionaires = {}, forbes = [], linksConfig = {}, sources = {}, nowIso }) {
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
  return { files, stats: { ...stats, elus: elus.recent.length, milliardaires: md.declarations.length } };
}

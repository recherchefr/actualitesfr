// Interface du Radar : lecture des vues publiques produites par la collecte horaire.
// Tout le contenu externe est inséré en texte (aucun innerHTML sur des données de source)
// et seuls les liens https ou internes aux fiches sont rendus cliquables.
import { bulletinHTML, signalLabel, fmtDate, fmtDateTime } from './lib/render.mjs';

const DATA_BASE = 'https://raw.githubusercontent.com/recherchefr/actualitesfr/donnees/public/';
const STALE_AFTER_MS = 3 * 3_600_000;
const $ = id => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'href') {
      const safe = safeHref(value);
      if (safe) node.setAttribute('href', safe);
    } else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function safeHref(value) {
  if (/^\/(milliardaires|contact|methodologie|entreprises|intelligence|radar)\//.test(value) || value.startsWith('#')) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function ago(iso) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} jours`;
}

async function getJSON(name) {
  const response = await fetch(DATA_BASE + name, { cache: 'no-store' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

const SOURCE_NAMES = { sec: 'SEC EDGAR', amf: 'AMF (BDIF)', house: 'Chambre des représentants (élus)', senate: 'Sénat (élus)', gleif: 'GLEIF', gdelt: 'GDELT', x: 'X' };
const STATUS_NAMES = { ok: 'opérationnelle', partiel: 'partielle', erreur: 'en erreur', desactive: 'désactivée', inactif: 'sans appel', pause: 'en pause (limite de requêtes)' };

function renderStatus(view, status) {
  const box = $('rd-status');
  box.replaceChildren();
  const dataTime = view?.generatedAt;
  const stale = dataTime && Date.now() - Date.parse(dataTime) > STALE_AFTER_MS;
  const failedLater = status && !status.ok && (!dataTime || Date.parse(status.lastAttempt) > Date.parse(dataTime));
  box.className = 'rd-status' + (stale || failedLater ? ' rd-warn' : '');
  if (dataTime) {
    box.append(el('p', {}, el('strong', {}, 'Données arrêtées au ' + fmtDateTime(dataTime)), ' (' + ago(dataTime) + ').'));
  }
  if (failedLater) box.append(el('p', {}, `Dernière tentative de collecte en échec ${ago(status.lastAttempt)} : les données affichées sont les dernières valides.`));
  else if (stale) box.append(el('p', {}, 'Ces données ont plus de trois heures : la collecte horaire n’a pas abouti depuis.'));
  const health = status?.sources || view?.sourceHealth || {};
  box.append(el('ul', { class: 'rd-sources', 'aria-label': 'État des sources' },
    Object.entries(SOURCE_NAMES).map(([id, name]) => {
      const h = health[id] || {};
      return el('li', { class: 'rd-src rd-src-' + (h.status || 'inactif') },
        name + ' : ' + (STATUS_NAMES[h.status] || 'inconnue'),
        h.lastSuccess && h.status !== 'ok' ? ' (dernier succès ' + ago(h.lastSuccess) + ')' : '');
    })));
}

function renderKpis(view) {
  const companies = view.companies;
  const filings7d = companies.reduce((sum, c) => sum + (c.filings7d || 0), 0);
  const alerts = companies.filter(c => ['pic', 'hausse'].includes(c.coverage?.signal)).length;
  const articles = companies.reduce((sum, c) => sum + (c.coverage?.last24h || 0), 0);
  const box = $('rd-kpis');
  box.replaceChildren(
    el('div', {}, el('b', {}, companies.length), el('span', {}, 'entreprises suivies')),
    el('div', {}, el('b', {}, filings7d), el('span', {}, 'documents officiels SEC sur 7 jours')),
    el('div', {}, el('b', {}, alerts), el('span', {}, 'hausses ou pics de couverture')),
    el('div', {}, el('b', {}, articles.toLocaleString('fr-FR')), el('span', {}, 'articles indexés en 24 h (GDELT)')),
  );
  box.hidden = false;
}

function identityBadges(company) {
  const badges = [];
  const lei = company.identity?.lei || {};
  if (lei.status === 'verified') badges.push(el('a', { class: 'rd-badge rd-ok', href: lei.url, rel: 'noopener', target: '_blank', title: lei.legalName }, 'LEI ' + lei.lei));
  else badges.push(el('span', { class: 'rd-badge', title: 'Aucune correspondance exacte et unique dans le registre GLEIF' }, 'LEI non confirmé'));
  const sec = company.identity?.sec || {};
  if (sec.status === 'verified') badges.push(el('a', { class: 'rd-badge rd-ok', href: sec.url, rel: 'noopener', target: '_blank' }, 'SEC ' + (sec.tickers?.[0] || 'CIK ' + Number(sec.cik))));
  else if (sec.status === 'discordance') badges.push(el('span', { class: 'rd-badge rd-bad' }, 'SEC : identité discordante, données écartées'));
  else if (sec.status === 'desactive') badges.push(el('span', { class: 'rd-badge' }, 'SEC non activée'));
  return badges;
}

function coverageBlock(company) {
  const c = company.coverage || {};
  if (typeof c.last24h !== 'number') return el('p', { class: 'rd-cov' }, 'Couverture médiatique : ', signalLabel(c.signal));
  return el('div', { class: 'rd-cov' },
    el('span', { class: 'rd-cov-n' }, c.last24h.toLocaleString('fr-FR')),
    el('span', {}, ' articles en 24 h', c.dailyAverage !== undefined ? ` · moyenne ${String(c.dailyAverage).replace('.', ',')} par jour sur la période précédente` : ''),
    el('span', { class: 'rd-chip rd-chip-' + c.signal }, signalLabel(c.signal) + (c.ratio ? ' · ×' + String(c.ratio).replace('.', ',') : '')));
}

function list(items, render, limit, emptyText) {
  if (!items.length) return el('p', { class: 'rd-empty' }, emptyText);
  const visible = el('ul', { class: 'rd-list' }, items.slice(0, limit).map(render));
  if (items.length <= limit) return visible;
  const more = el('details', {}, el('summary', {}, `Afficher ${items.length - limit} de plus`), el('ul', { class: 'rd-list' }, items.slice(limit).map(render)));
  return el('div', {}, visible, more);
}

function companyCard(company) {
  const filing = f => el('li', {},
    el('time', { datetime: f.acceptedAt || f.filingDate }, fmtDate(f.acceptedAt || f.filingDate)), ' ',
    el('a', { href: f.url, rel: 'noopener', target: '_blank' }, f.title));
  const article = a => el('li', {},
    el('a', { href: a.url, rel: 'noopener nofollow', target: '_blank' }, a.title),
    el('span', { class: 'rd-meta' }, ` ${a.domain} · ${fmtDateTime(a.seenAt)}${a.language ? ' · ' + a.language : ''}`));
  const post = p => el('li', {},
    el('a', { href: p.url, rel: 'noopener nofollow', target: '_blank' }, '@' + p.author.username), ' : ', p.text,
    el('span', { class: 'rd-meta' }, ' ' + fmtDateTime(p.createdAt)));
  return el('article', { class: 'rd-card', id: company.id },
    el('header', {},
      el('h3', {}, company.name),
      el('p', { class: 'rd-meta' }, [company.sector, company.country].filter(Boolean).join(' · ')),
      company.billionaires?.length ? el('p', { class: 'rd-people' }, company.billionaires.map((b, i) => [i ? ', ' : '',
        el('a', { href: b.url }, b.name), b.rank ? ` (n° ${b.rank} Forbes 2026)` : ''])) : null,
      el('div', { class: 'rd-badges' }, identityBadges(company))),
    coverageBlock(company),
    el('h4', {}, 'Documents officiels récents'),
    company.identity?.sec?.status === 'non_applicable'
      ? el('p', { class: 'rd-empty' }, 'Société non soumise au dépôt SEC : sources officielles nationales à intégrer.')
      : list(company.filings || [], filing, 4, 'Aucun document collecté.'),
    el('h4', {}, 'Liens médias des dernières heures ', el('span', { class: 'rd-meta' }, '(non vérifiés)')),
    list(company.media?.articles || [], article, 4, 'Aucun lien collecté.'),
    company.social?.length ? [el('h4', {}, 'Déclarations publiques sur X'), list(company.social, post, 3, '')] : null);
}

function matches(company, query) {
  if (!query) return true;
  const haystack = [company.name, company.sector, company.country,
    ...(company.billionaires || []).map(b => b.name),
    ...(company.filings || []).map(f => f.title),
    ...(company.media?.articles || []).map(a => a.title)].join(' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return query.split(/\s+/).every(term => haystack.includes(term));
}

function renderGrid(view) {
  const query = $('rd-q').value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const filter = $('rd-filter').value;
  const sort = $('rd-sort').value;
  let companies = view.companies.filter(c => matches(c, query));
  if (filter === 'alerts') companies = companies.filter(c => ['pic', 'hausse'].includes(c.coverage?.signal));
  if (filter === 'filings') companies = companies.filter(c => c.filings7d > 0);
  const latestFiling = c => Date.parse(c.filings?.[0]?.acceptedAt || c.filings?.[0]?.filingDate || 0) || 0;
  companies.sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'fr')
    : sort === 'filings' ? (a, b) => latestFiling(b) - latestFiling(a)
    : (a, b) => (b.coverage?.ratio ?? -1) - (a.coverage?.ratio ?? -1));
  $('rd-grid').replaceChildren(...companies.map(companyCard));
  $('rd-count').textContent = companies.length === view.companies.length
    ? `${companies.length} entreprises`
    : `${companies.length} entreprise${companies.length > 1 ? 's' : ''} sur ${view.companies.length}`;
}

function openBulletin(view) {
  const url = URL.createObjectURL(new Blob([bulletinHTML(view)], { type: 'text/html;charset=utf-8' }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function main() {
  const [view, status] = await Promise.allSettled([getJSON('latest.json'), getJSON('status.json')]);
  const data = view.status === 'fulfilled' && Array.isArray(view.value?.companies) ? view.value : null;
  const health = status.status === 'fulfilled' ? status.value : null;
  if (!data) {
    $('rd-status').className = 'rd-status rd-warn';
    $('rd-status').replaceChildren(el('p', {}, health
      ? `Aucune donnée publiée pour l’instant. Dernière tentative de collecte ${ago(health.lastAttempt)}.`
      : 'Les données ne sont pas disponibles pour le moment. La page n’affiche aucune information de remplacement.'));
    return;
  }
  renderStatus(data, health);
  renderKpis(data);
  $('rd-controls').hidden = false;
  for (const id of ['rd-q', 'rd-filter', 'rd-sort']) $(id).addEventListener('input', () => renderGrid(data));
  $('rd-bulletin').addEventListener('click', () => openBulletin(data));
  renderGrid(data);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

main().catch(error => {
  $('rd-status').className = 'rd-status rd-warn';
  $('rd-status').textContent = 'Erreur d’affichage : ' + String(error.message || error).slice(0, 120);
});

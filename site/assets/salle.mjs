// Home d'Actualites.fr : blocs vivants. Tout vient de la branche « donnees » publiée par la collecte (status.json,
// dirigeants.json, journal.json) et des calendriers de lib/marches.mjs ; rien n'est simulé. Si une donnée manque,
// le contenu statique vérifié reste affiché. Aucun innerHTML pour les données : textContent et nœuds créés un à un ;
// liens externes limités aux documents officiels (sec.gov, bdif.amf-france.org).
import { duree, etatMarche, prochaineLettre, prochainScan } from './marches.mjs';

const BASE = 'https://raw.githubusercontent.com/recherchefr/actualitesfr/donnees/public/';
const DAY = 86_400_000;
const calme = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; };
const official = u => typeof u === 'string' && /^https:\/\/(www\.sec\.gov|bdif\.amf-france\.org)\//.test(u);
const fetchJSON = (url, ms = 8000) => {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  if (ctrl) setTimeout(() => ctrl.abort(), ms);
  return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(r => (r.ok ? r.json() : null)).catch(() => null);
};
const donnee = name => fetchJSON(BASE + name + '?t=' + Math.floor(Date.now() / 300_000));

const money = (v, cur) => (typeof v !== 'number' ? '' : (cur === 'EUR' || cur === 'USD')
  ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 2 }).format(v)
  : new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 2 }).format(v));
const heure = ms => {
  const [h, m] = new Date(ms).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).split(':');
  return `${Number(h)} h${m === '00' ? '' : ' ' + m}`;
};
// Durée sans les secondes, pour le bandeau : « 38 min », « 11 h 21 », « 2 j 04 h ».
const courte = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : duree(ms); };
const jour = ms => new Date(ms).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'short' });
const jourCourt = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const ilya = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'à l’instant' : `il y a ${courte(Date.now() - ms)}`; };
const STATUT = { ok: 'à jour', partiel: 'partielle', erreur: 'en erreur', pause: 'en pause', desactive: 'désactivée', inactif: 'sans appel' };
const proche = name => { const m = /^(.*?)\s+personne\s+(?:étroitement\s+)?li[ée]e\s+à\s+(.+)$/i.exec(name || ''); return m ? 'Personne liée à ' + m[2] : name || 'Déclarant'; };
const effDate = r => (r.date && (!r.filingDate || r.date <= r.filingDate) ? r.date : r.filingDate || r.date);

let status = null;
let pages = null;
const pageSociete = r => {
  if (!pages) return null;
  const keys = r.source === 'amf' ? ['fr:' + r.issuer?.lei, 'fr:isin:' + r.issuer?.isin] : ['us:' + r.issuer?.cik];
  for (const k of keys) if (pages.societes?.[k]) return 'societe/' + pages.societes[k] + '/';
  return null;
};

// ---------------------------------------------------------------- horloges (chaque seconde)
function marcheTexte(e) {
  if (!e || e.horsCalendrier) return { big: 'calendrier à venir', sub: 'Calendrier officiel non encore publié.', on: false };
  const quand = `${jour(e.at)} à ${heure(e.at)}`;
  return e.ouvert
    ? { big: duree(e.at - Date.now()), sub: `Ouverte. Clôture ${e.seance === 'ecourtee' ? 'anticipée ' : ''}à ${heure(e.at)} (heure de Paris).`, on: true, court: `ouverte, clôture dans ${courte(e.at - Date.now())}` }
    : { big: duree(e.at - Date.now()), sub: `Fermée. Ouverture ${quand} (heure de Paris)${e.seance === 'ecourtee' ? ', séance écourtée' : ''}.`, on: false, court: `ouverture dans ${courte(e.at - Date.now())}` };
}
function setDot(id, on, err) { const d = $(id); if (d) d.className = 'dot' + (on ? ' on' : '') + (err ? ' err' : ''); }
function setLive(id, label, text, on, err) {
  const n = $(id); if (!n) return;
  n.textContent = '';
  n.appendChild(el('span', 'dot' + (on ? ' on' : '') + (err ? ' err' : '')));
  n.appendChild(el('b', '', label + ' '));
  n.appendChild(el('span', 'cd', text));
}
function tick() {
  const now = Date.now();
  for (const [id, key] of [['ws', 'wallstreet'], ['pa', 'paris']]) {
    const t = marcheTexte(etatMarche(key, now));
    $('ck-' + id).textContent = t.big;
    $('ck-' + id + '-sub').textContent = t.sub;
    setDot('ck-' + id + '-dot', t.on);
    setLive('lv-' + id, key === 'wallstreet' ? 'Wall Street' : 'Bourse de Paris', t.court || t.big, t.on);
  }
  const next = prochainScan(now);
  const last = status?.lastAttempt ? Date.parse(status.lastAttempt) : null;
  const sec = status?.sources?.sec?.status;
  const amf = status?.sources?.amf?.status;
  const err = sec === 'erreur' || amf === 'erreur';
  $('ck-scan').textContent = duree(next - now);
  $('ck-scan-sub').textContent = `Passage prévu vers ${heure(next)}` + (last ? `. Dernier ${ilya(last)} : SEC ${STATUT[sec] || 'inconnue'}, AMF ${STATUT[amf] || 'inconnue'}.` : '.');
  setDot('ck-scan-dot', !!last && !err, err);
  setLive('lv-scan', 'Scan', last ? `${ilya(last)}, prochain dans ${courte(next - now)}` : `prochain dans ${courte(next - now)}`, !!last && !err, err);
  const lettre = prochaineLettre(now);
  if (lettre) {
    $('ck-lettre').textContent = duree(lettre.at - now);
    $('ck-lettre-sub').textContent = `Arrêtée ${jour(lettre.at)} à 6 h (heure de Paris), avec les déclarations publiées la veille.`;
    setLive('lv-lettre', 'Lettre', `dans ${courte(lettre.at - now)}`, true);
  }
}

// ---------------------------------------------------------------- radar des 7 derniers jours
const SVGNS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, text) => { const n = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); if (text) n.textContent = text; return n; };
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
// Exemples vérifiés affichés si les données ne sont pas joignables.
const RADAR_SECOURS = [
  { market: 'us', name: 'Tower Semiconductor', value: 4686295, currency: 'USD', date: '2026-12-07', direction: 'vente' },
  { market: 'fr', name: 'Air Liquide', value: 13861444.68, currency: 'EUR', date: '2026-12-08', direction: 'vente' },
  { market: 'fr', name: 'Dassault Systèmes', value: 687548, currency: 'EUR', date: '2026-12-07', direction: 'vente' },
  { market: 'fr', name: 'Unibail-Rodamco-Westfield', value: 382080, currency: 'EUR', date: '2026-12-08', direction: 'vente' },
  { market: 'fr', name: 'Eramet', value: 585816, currency: 'EUR', date: '2026-12-04', direction: 'achat' },
  { market: 'fr', name: 'Freelance.com', value: 368369, currency: 'EUR', date: '2026-12-08', direction: 'achat' },
];
function drawRadar(ops, nowMs, live) {
  const root = $('radar'); if (!root) return;
  [...root.childNodes].forEach(n => { if (n.nodeName !== 'title') root.removeChild(n); });
  const C = 200, R0 = 20, R = 178;
  const rOf = days => R0 + Math.min(7, Math.max(0, days)) / 7 * (R - R0);
  const defs = svg('defs');
  const g = svg('linearGradient', { id: 'bal', x1: '0', y1: '0', x2: '1', y2: '0' });
  g.appendChild(svg('stop', { offset: '0', 'stop-color': '#D4AF37', 'stop-opacity': '0' }));
  g.appendChild(svg('stop', { offset: '1', 'stop-color': '#D4AF37', 'stop-opacity': '.28' }));
  defs.appendChild(g); root.appendChild(defs);
  for (const d of [1, 3, 5, 7]) {
    root.appendChild(svg('circle', { cx: C, cy: C, r: rOf(d), fill: 'none', stroke: 'rgba(212,175,55,.28)', 'stroke-width': 1 }));
    root.appendChild(svg('text', { x: C + 4, y: C - rOf(d) + 13, fill: '#9FB7AA', 'font-size': 11, 'font-family': 'Archivo, sans-serif' }, d === 1 ? '1 jour' : d + ' jours'));
  }
  root.appendChild(svg('line', { x1: C, y1: C - R, x2: C, y2: C + R, stroke: 'rgba(212,175,55,.35)', 'stroke-width': 1 }));
  root.appendChild(svg('text', { x: C + 10, y: 18, fill: '#E4ECE7', 'font-size': 13, 'font-weight': 600, 'font-family': 'Archivo, sans-serif' }, 'Wall Street'));
  root.appendChild(svg('text', { x: C - 10, y: 18, fill: '#E4ECE7', 'font-size': 13, 'font-weight': 600, 'text-anchor': 'end', 'font-family': 'Archivo, sans-serif' }, 'Paris'));
  if (!calme) {
    const sw = svg('g', { class: 'sweep' });
    sw.appendChild(svg('path', { d: `M${C},${C} L${C + R},${C} A${R},${R} 0 0,0 ${C + R * Math.cos(-Math.PI / 6)},${C + R * Math.sin(-Math.PI / 6)} Z`, fill: 'url(#bal)' }));
    sw.appendChild(svg('line', { x1: C, y1: C, x2: C + R, y2: C, stroke: 'rgba(212,175,55,.7)', 'stroke-width': 1.5 }));
    root.appendChild(sw);
  }
  root.appendChild(svg('circle', { cx: C, cy: C, r: 3, fill: '#D4AF37' }));
  const max = Math.max(1, ...ops.map(o => o.value || 0));
  const placed = ops.map(o => {
    const days = (nowMs - Date.parse(o.date + 'T12:00:00Z')) / DAY;
    const f = 0.06 + hash(o.name + o.date + o.value) * 0.88;
    const a = o.market === 'us' ? (-90 + f * 180) * Math.PI / 180 : (90 + f * 180) * Math.PI / 180;
    const r = rOf(days);
    return { ...o, x: C + r * Math.cos(a), y: C + r * Math.sin(a), size: 3.5 + 10 * Math.sqrt((o.value || 0) / max) };
  }).filter(o => Number.isFinite(o.x));
  for (const o of placed.sort((a, b) => b.size - a.size)) {
    const dot = svg('circle', { cx: o.x.toFixed(1), cy: o.y.toFixed(1), r: o.size.toFixed(1), fill: o.direction === 'vente' ? '#F08B9B' : '#5FD3A5', 'fill-opacity': '.82', stroke: '#062619', 'stroke-width': 1 });
    dot.appendChild(svg('title', {}, `${o.name} · ${o.direction === 'vente' ? 'vente' : 'achat'} ${money(o.value, o.currency)} · ${jourCourt(o.date)}`));
    root.appendChild(dot);
  }
  for (const o of [...placed].sort((a, b) => (b.value || 0) - (a.value || 0)).slice(0, 4)) {
    const label = o.name.length > 22 ? o.name.slice(0, 21) + '…' : o.name;
    const w = label.length * 6.6;
    let right = o.x >= C;
    if (right && o.x + o.size + 4 + w > 396) right = false;
    if (!right && o.x - o.size - 4 - w < 4) right = true;
    root.appendChild(svg('text', { x: (o.x + (right ? 1 : -1) * (o.size + 4)).toFixed(1), y: (o.y + 4).toFixed(1), fill: '#fff', 'font-size': 12, 'font-family': 'Archivo, sans-serif', 'text-anchor': right ? 'start' : 'end', 'paint-order': 'stroke', stroke: '#062619', 'stroke-width': 4 }, label));
  }
  const cap = $('radar-cap');
  if (cap && live) {
    cap.textContent = '';
    cap.appendChild(el('b', '', `${placed.length} opérations sur 7 jours. `));
    cap.appendChild(document.createTextNode('Ventes en rose, achats en vert ; plus un point est près du centre, plus l’opération est récente ; sa taille suit le montant déclaré. Wall Street à droite, Paris à gauche. Survolez un point pour le détail.'));
  }
}

// ---------------------------------------------------------------- journal du scan
function journalItem(e) {
  const li = el('li');
  const t = Date.parse(e.at);
  const today = new Date(t).toDateString() === new Date().toDateString();
  li.appendChild(el('time', '', today ? heure(t) : `${jourCourt(e.at.slice(0, 10))} ${heure(t)}`));
  const who = el('div', 'who');
  who.appendChild(el('span', 'srcb', e.source));
  const name = el('b', '', e.societe || 'Émetteur');
  who.appendChild(name);
  if (e.declarant) who.appendChild(document.createTextNode(' · ' + proche(e.declarant)));
  who.appendChild(el('br'));
  who.appendChild(el('span', 'verdict v-' + (e.type || 'autre'), e.texte || ''));
  for (const a of (e.alertes || []).slice(0, 2)) who.appendChild(el('span', 'alerte', a));
  if (official(e.url)) { const a = el('a', 'small', 'document'); a.href = e.url; a.rel = 'noopener'; who.appendChild(document.createTextNode(' ')); who.appendChild(a); }
  li.appendChild(who);
  li.appendChild(el('span', 'amt', money(e.montant, e.devise)));
  return li;
}
function drawJournal(j) {
  const list = $('journal'); if (!list || !j?.entrees?.length) return;
  const src = $('j-src');
  const p = j.passage || {};
  if (src) src.textContent = `Dernier passage ${p.at ? `le ${jour(Date.parse(p.at))} à ${heure(Date.parse(p.at))}` : ''} : ${p.nouvellesOperations ?? 0} nouvelle${p.nouvellesOperations > 1 ? 's' : ''} opération${p.nouvellesOperations > 1 ? 's' : ''} lue${p.nouvellesOperations > 1 ? 's' : ''}. Les verdicts les plus récents d’abord.`;
  const items = [...j.entrees].sort((a, b) => b.at.localeCompare(a.at) || (b.montant || 0) - (a.montant || 0)).slice(0, 16).map(journalItem);
  list.textContent = '';
  if (calme) { items.forEach(i => list.appendChild(i)); return; }
  items.forEach((item, i) => setTimeout(() => { item.classList.add('j-new'); list.appendChild(item); }, 140 * i));
}
function drawTicker(j) {
  const tk = $('ticker'); if (!tk || !j?.entrees?.length) return;
  const recent = Date.parse(j.generatedAt || 0) - DAY;
  const items = j.entrees.filter(e => (e.type === 'vente' || e.type === 'achat') && typeof e.montant === 'number' && Date.parse(e.at) >= recent)
    .sort((a, b) => b.montant - a.montant).slice(0, 8);
  if (items.length < 3) return;
  tk.textContent = '';
  for (const e of items) {
    const s = el('span');
    s.appendChild(el('b', '', e.publie ? jourCourt(e.publie) : ''));
    s.appendChild(el('i', '', e.source));
    s.appendChild(document.createTextNode(`${e.societe} : ${proche(e.declarant)}, ${(e.texte || '').toLowerCase()} ${money(e.montant, e.devise)}`.trim()));
    tk.appendChild(s);
  }
}

// ---------------------------------------------------------------- classements Wall Street et Paris
function rankItem(r) {
  const li = el('li');
  const head = el('span');
  const href = pageSociete(r);
  if (href) { const a = el('a', '', r.issuer?.name || 'Émetteur'); a.href = href; const b = el('b'); b.appendChild(a); head.appendChild(b); }
  else head.appendChild(el('b', '', r.issuer?.name || 'Émetteur'));
  li.appendChild(head);
  li.appendChild(el('span', 'amt', money(r.value, r.currency === 'EUR' ? 'EUR' : r.source === 'amf' ? r.currency : 'USD')));
  const owner = r.owners?.[0] || {};
  const meta = el('span', 'meta', `${proche(owner.name)}${owner.roles?.length ? ', ' + owner.roles[0] : ''} · ${jourCourt(effDate(r))}${r.lignes > 1 ? ` · ${r.lignes} ordres` : ''}${r.plan10b5_1 ? ' · plan 10b5-1' : ''}${(r.flags || []).includes('lie_plan') ? ' · liée à un plan' : ''} `);
  if (official(r.url)) { const a = el('a', '', r.source === 'amf' ? 'AMF' : 'SEC'); a.href = r.url; a.rel = 'noopener'; meta.appendChild(a); }
  li.appendChild(meta);
  return li;
}
function fillRank(id, rows, vide) {
  const ol = $(id); if (!ol || !Array.isArray(rows)) return;
  ol.textContent = '';
  if (!rows.length) { ol.appendChild(el('li', 'empty', vide)); return; }
  rows.slice(0, 8).forEach(r => ol.appendChild(rankItem(r)));
}
function drawRanks(d) {
  fillRank('us-ventes', d.ventes, 'Aucune vente déclarée sur la période.');
  fillRank('us-achats', d.achats, 'Aucun achat déclaré sur la période.');
  const fr = d.france || {};
  fillRank('fr-ventes', fr.ventes, 'Aucune cession déclarée sur la période.');
  fillRank('fr-achats', fr.achats, 'Aucun achat déclaré sur la période.');
  const g = $('us-groupes');
  if (g && Array.isArray(d.ventesGroupees) && d.ventesGroupees.length) {
    const ul = g.querySelector('ul'); ul.textContent = '';
    for (const c of d.ventesGroupees.slice(0, 5)) {
      ul.appendChild(el('li', '', `${c.issuer?.name} : ${c.owners.length} dirigeants vendent ${money(c.value, c.currency)} (${c.transactions} opérations, ${c.from === c.to ? jourCourt(c.from) : `du ${jourCourt(c.from)} au ${jourCourt(c.to)}`})`));
    }
    g.hidden = false;
  }
  const maj = d.generatedAt ? ` Mis à jour le ${jour(Date.parse(d.generatedAt))} à ${heure(Date.parse(d.generatedAt))}.` : '';
  if ($('us-src')) $('us-src').textContent = `Formulaires 4 déposés à la SEC sur les ${d.fenetreJours || 7} derniers jours, montants tels que déclarés, en dollars. Achats automatiques (ESPP, dividendes) et remises d’actions écartés.${maj}`;
  if ($('fr-src')) $('fr-src').textContent = `Déclarations publiées par l’AMF sur les ${d.fenetreJours || 7} derniers jours, montants tels que déclarés. Remises d’actions de performance et allers-retours écartés.${maj}`;
}

// ---------------------------------------------------------------- « Ce matin » et chiffres de la collecte
function drawToday(d) {
  const fr = d.france || {};
  const rows = [...(d.ventes || []).slice(0, 2), ...(d.achats || []).slice(0, 1), ...(fr.ventes || []).slice(0, 1), ...(fr.achats || []).slice(0, 1)];
  const list = $('today-list'); const source = $('today-source');
  if (rows.length < 3 || !list || !source) return;
  list.textContent = '';
  for (const t of rows) {
    const achat = t.direction === 'achat';
    const eur = t.currency === 'EUR';
    const owner = t.owners?.[0] || {};
    const item = el('div', 'sig');
    item.appendChild(el('span', 'pill ' + (achat ? 'p-achat' : 'p-vente'), achat ? (t.codeLabel === 'Souscription' ? 'Souscription' : 'Achat') : 'Vente'));
    item.appendChild(el('span', 'amt', money(t.value, eur ? 'EUR' : 'USD')));
    const p = el('p');
    p.appendChild(el('strong', '', t.issuer?.name || 'Émetteur'));
    p.appendChild(document.createTextNode(' · ' + proche(owner.name) + (owner.roles?.length ? ', ' + owner.roles[0] : '') + (eur ? ' · Paris' : ' · Wall Street')));
    item.appendChild(p);
    if (t.lignes > 1) item.appendChild(el('span', 'flag', t.lignes + ' ordres regroupés'));
    if ((t.flags || []).includes('lie_plan')) item.appendChild(el('span', 'flag', 'Liée à un plan d’actions de performance'));
    if (t.plan10b5_1) item.appendChild(el('span', 'flag', 'Vente programmée (plan 10b5-1)'));
    if (official(t.url)) { const a = el('a', 'small', eur ? 'Déclaration AMF' : 'Dépôt SEC'); a.href = t.url; a.rel = 'noopener'; a.style.marginLeft = '4px'; item.appendChild(a); }
    list.appendChild(item);
  }
  source.textContent = `Wall Street et Paris · plus grosses opérations sur ${d.fenetreJours || 7} jours · mis à jour le ` +
    (d.generatedAt ? new Date(d.generatedAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' }) : '');
  const num = (id, v, capped) => { if ($(id) && typeof v === 'number') $(id).textContent = new Intl.NumberFormat('fr-FR').format(v) + (capped && v >= 20 ? '+' : ''); };
  num('st-amf', fr.declarationsLues);
  num('st-sec', d.couverture?.documentsLus);
  num('st-tard', Array.isArray(fr.tardives) ? fr.tardives.length : null, true);
  num('st-rem', Array.isArray(fr.remises) ? fr.remises.length : null, true);
  if ($('st-src') && d.generatedAt) $('st-src').textContent = 'Lus sur les 30 derniers jours. Relevé publié le ' +
    new Date(d.generatedAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' }) + '.';
}

function radarOps(d) {
  const fr = d.france || {};
  const map = (rows, market) => (rows || []).filter(r => typeof r.value === 'number' && effDate(r)).map(r => ({
    market, name: r.issuer?.name || 'Émetteur', value: r.value, currency: market === 'fr' ? 'EUR' : 'USD', date: effDate(r), direction: r.direction,
  }));
  return [...map(d.ventes, 'us'), ...map(d.achats, 'us'), ...map(fr.ventes, 'fr'), ...map(fr.achats, 'fr')];
}

// ---------------------------------------------------------------- élus américains et milliardaires (pages construites)
const clerk = u => typeof u === 'string' && /^https:\/\/disclosures-clerk\.house\.gov\/public_disc\//.test(u);
const nf = new Intl.NumberFormat('fr-FR');
const fourchette = o => (typeof o.min !== 'number' ? 'montant non lu' : o.plus || typeof o.max !== 'number'
  ? `plus de ${nf.format(o.min)} $` : `${nf.format(o.min)} à ${nf.format(o.max)} $`);
// Nom court d'un titre pour la home (« NVIDIA Corporation - Common Stock » -> « NVIDIA ») ; la page Élus garde le nom déclaré.
const NOMS_ACTIF = s => String(s || '').replace(/\s+-\s+.*$/, '').replace(/\s+(Class [A-Z]\s+)?(Common Stock|Ordinary Shares|Common Shares)\b.*$/i, '')
  .replace(/,?\s+(Inc\.?|Incorporated|Corporation|Corp\.?|Company|plc|Ltd\.?)(\s.*)?$/i, '').trim();
// Titre sans symbole : bons du Trésor américain rendus lisibles (« US Treas Bills ... Mat 2/25/2027 »).
const titreLibre = a => {
  if (!/^U\.?S\.?\s+Treas/i.test(a || '')) return a;
  const m = /Mat\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(a);
  return 'Bons du Trésor américain' + (m ? ` (échéance ${m[2]}/${m[1]}/${m[3]})` : '');
};
function eluItem(o) {
  const li = el('li');
  const head = el('span');
  if (o.ticker) { head.appendChild(el('b', '', o.ticker)); head.appendChild(document.createTextNode(NOMS_ACTIF(o.actif))); }
  else head.appendChild(el('b', '', titreLibre(o.actif)));
  li.appendChild(head);
  li.appendChild(el('span', 'amt', fourchette(o)));
  const qui = `${o.membre}${o.etat ? ' (' + o.etat + ')' : ''}${o.detenteur && o.detenteur !== 'l’élu' ? ', détenu par : ' + o.detenteur : ''}`;
  const meta = el('span', 'meta', `${qui}, opération du ${jourCourt(o.date)}, déclarée le ${jourCourt(o.filingDate)}${o.tardive ? ', plus de 45 jours après' : ''} `);
  if (clerk(o.url)) { const a = el('a', '', 'PDF'); a.href = o.url; a.rel = 'noopener'; meta.appendChild(a); }
  li.appendChild(meta);
  return li;
}
function drawElus(e) {
  if (!e || !Array.isArray(e.achatsRecents) || !(e.achatsRecents.length + e.ventesRecents.length)) return;
  const fill = (id, rows, vide) => { const ol = $(id); if (!ol) return; ol.textContent = ''; if (!rows.length) ol.appendChild(el('li', 'empty', vide)); rows.forEach(o => ol.appendChild(eluItem(o))); };
  fill('el-achats', e.achatsRecents, 'Aucun achat dans les derniers rapports lus.');
  fill('el-ventes', e.ventesRecents, 'Aucune vente dans les derniers rapports lus.');
  if ($('el-n')) $('el-n').textContent = nf.format(e.achats + e.ventes);
  if ($('el-tard')) $('el-tard').textContent = nf.format(e.rapportsTardifs || 0);
  const t = $('el-titres');
  if (t && Array.isArray(e.titres) && e.titres.length) {
    t.textContent = '';
    t.appendChild(el('span', 'muted', 'Les plus échangés : '));
    t.appendChild(document.createTextNode(e.titres.slice(0, 4).map((x, i) => i === 0
      ? `${x.ticker} (${x.acheteurs} élu${x.acheteurs > 1 ? 's' : ''} acheteur${x.acheteurs > 1 ? 's' : ''}, ${x.vendeurs} vendeur${x.vendeurs > 1 ? 's' : ''})`
      : `${x.ticker} (${x.acheteurs} et ${x.vendeurs})`).join(', ')));
  }
  if ($('el-src') && e.generatedAt) $('el-src').textContent = `Rapports déposés par les membres de la Chambre des représentants et du Sénat (STOCK Act), montants par fourchette légale, ${e.jours} derniers jours. Mis à jour le ${jour(Date.parse(e.generatedAt))} à ${heure(Date.parse(e.generatedAt))}.`;
}
function drawMilliardaires(m) {
  if (!m || !Array.isArray(m.declarations)) return;
  const ol = $('mi-decl');
  if (ol && m.declarations.length) {
    ol.textContent = '';
    for (const d of m.declarations.slice(0, 5)) {
      const li = el('li');
      const head = el('span');
      const b = el('b', '', d.nom); head.appendChild(b);
      if (d.rang) head.appendChild(el('small', 'muted', `n° ${d.rang} Forbes`));
      li.appendChild(head);
      li.appendChild(el('span', 'amt', typeof d.valeur === 'number' ? money(d.valeur, d.devise) : typeof d.titres === 'number' ? nf.format(d.titres) + ' titres' : ''));
      const quoi = `${d.nature}${d.societe ? ', ' + d.societe : ''}`;
      const meta = el('span', 'meta', `${d.conjointe ? capital(d.conjointe) + ' : ' : ''}${quoi}${d.sens ? ' (' + d.sens + ')' : ''}, ${jourCourt(d.date)} `);
      if (official(d.url)) { const a = el('a', '', 'SEC'); a.href = d.url; a.rel = 'noopener'; if (/amf/.test(d.url)) a.textContent = 'AMF'; meta.appendChild(a); }
      li.appendChild(meta);
      ol.appendChild(li);
    }
  }
  const og = $('mi-groupes');
  if (og && Array.isArray(m.groupes) && m.groupes.length) {
    og.textContent = '';
    for (const g of [...m.groupes].sort((a, b) => (b.venteMontants?.USD || b.venteMontants?.EUR || 0) - (a.venteMontants?.USD || a.venteMontants?.EUR || 0)).slice(0, 5)) {
      const li = el('li');
      const head = el('span'); const b = el('b');
      if (g.slug) { const a = el('a', '', g.nom); a.href = 'societe/' + g.slug + '/'; b.appendChild(a); } else b.textContent = g.nom;
      head.appendChild(b); li.appendChild(head);
      const cur = g.venteMontants?.USD !== undefined ? 'USD' : 'EUR';
      li.appendChild(el('span', 'amt', g.cessions ? money(g.venteMontants?.[cur], cur) : ''));
      li.appendChild(el('span', 'meta', `${g.cessions} cession${g.cessions > 1 ? 's' : ''} déclarée${g.cessions > 1 ? 's' : ''}, ${g.achats ? g.achats + ' achat' + (g.achats > 1 ? 's' : '') : 'aucun achat'}`));
      og.appendChild(li);
    }
  }
  if ($('mi-src') && m.generatedAt) $('mi-src').textContent = `Ventes, achats et donations déclarés par les 200 premières fortunes du classement Forbes (${m.suivis} reliées à un déclarant officiel), et ce que vendent les dirigeants de leurs groupes. Mis à jour le ${jour(Date.parse(m.generatedAt))} à ${heure(Date.parse(m.generatedAt))}.`;
}
const capital = t => (t ? t[0].toUpperCase() + t.slice(1) : t);

// ---------------------------------------------------------------- démarrage et rafraîchissement
async function charger(premier) {
  const local = name => fetchJSON(name + '?t=' + Math.floor(Date.now() / 300_000));
  const [st, d, j, idx, elus, mil] = await Promise.all([donnee('status.json'), donnee('dirigeants.json'), donnee('journal.json'), pages ? pages : fetchJSON('societes/index.json'), local('elus/index.json'), local('milliardaires/index.json')]);
  if (st) status = st;
  if (idx) pages = idx;
  if (d && Array.isArray(d.ventes)) {
    drawToday(d);
    drawRanks(d);
    const ops = radarOps(d);
    if (ops.length) drawRadar(ops, Date.now(), true);
  } else if (premier) {
    drawRadar(RADAR_SECOURS, Date.parse('2026-12-09T20:00:00Z'), false);
  }
  if (j) { if (premier || j.generatedAt !== charger.vu) { drawJournal(j); drawTicker(j); } charger.vu = j.generatedAt; }
  drawElus(elus);
  drawMilliardaires(mil);
  tick();
}
drawRadar([], Date.now(), false);
tick();
setInterval(tick, 1000);
charger(true);
setInterval(() => charger(false), 300_000);

// Pages statiques générées depuis l'état de collecte : une page par société, une par déclarant (dirigeant,
// administrateur ou personne liée), les annuaires et la lettre du matin avec son archive.
// Aucun texte généré par IA : chaque ligne vient d'une déclaration officielle datée (SEC, AMF), avec son lien.
// Rapprochement prudent : un déclarant américain est identifié par son CIK ; un déclarant français (sans
// identifiant public) par son nom ET la société, pour ne jamais fusionner deux homonymes.
import { esc, fmtDate, flagText, isRelative, ownerDisplayName } from './render.mjs';
import { aggregateByFiling, effectiveDate, normalizeInsiderRow } from './form4.mjs';
import { normName, slugify } from './identity.mjs';

const DAY = 86_400_000;
const intFR = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const MONEY = {
  EUR: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }),
  USD: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }),
};
const PRICE = {
  EUR: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 }),
  USD: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 }),
};

// Devise d'une ligne : SEC en dollars ; AMF selon la déclaration (« Euro » le plus souvent). Autre devise :
// montant affiché avec son libellé d'origine et exclu des totaux.
export function currencyOf(row) {
  if (row.source !== 'amf') return 'USD';
  const c = String(row.currency || '').trim().toLowerCase();
  if (c === 'euro' || c === 'eur' || c === 'euros') return 'EUR';
  if (c === 'usd' || c.startsWith('dollar us') || c.startsWith('dollar amér')) return 'USD';
  return null;
}
export const money = (value, currency, raw) => (typeof value !== 'number' ? 'n.d.'
  : MONEY[currency] ? MONEY[currency].format(value) : intFR.format(value) + ' ' + (raw || 'devise non précisée'));
const price = (value, currency, raw) => (typeof value !== 'number' || value <= 0 ? '' : PRICE[currency]
  ? PRICE[currency].format(value) : intFR.format(value) + ' ' + (raw || ''));
// Versions échappées pour le HTML (une devise inconnue reprend le libellé déclaré, donc une donnée externe).
const M = (...args) => esc(money(...args));
const P = (...args) => esc(price(...args));

const opTime = r => Date.parse((effectiveDate(r) || '1970-01-01') + 'T00:00:00Z');
const latestFirst = (a, b) => (effectiveDate(b) || '').localeCompare(effectiveDate(a) || '')
  || (b.filingDate || '').localeCompare(a.filingDate || '') || String(a.id).localeCompare(String(b.id));

// Clé de société. SEC : CIK de l'émetteur. AMF : LEI ; une déclaration sans LEI est rattachée au LEI connu par
// l'ISIN (ou, à défaut, par le nom exact s'il ne désigne qu'un seul LEI), sinon à l'ISIN, sinon au nom.
export function companyKeyer(rows = []) {
  const byIsin = new Map();
  const byName = new Map();
  for (const r of rows) {
    if (r.source !== 'amf' || !r.issuer?.lei) continue;
    if (r.issuer.isin) byIsin.set(r.issuer.isin, r.issuer.lei);
    const n = normName(r.issuer.name || '');
    if (!byName.has(n)) byName.set(n, new Set());
    byName.get(n).add(r.issuer.lei);
  }
  return r => {
    if (r.source !== 'amf') return 'us:' + (r.issuer?.cik || 'nom:' + normName(r.issuer?.name || ''));
    const n = normName(r.issuer?.name || '');
    const lei = r.issuer?.lei || (r.issuer?.isin && byIsin.get(r.issuer.isin))
      || (byName.get(n)?.size === 1 ? [...byName.get(n)][0] : null);
    return 'fr:' + (lei || (r.issuer?.isin ? 'isin:' + r.issuer.isin : 'nom:' + n));
  };
}
export const companyKey = companyKeyer();
export const personKeyer = keyOf => (r, owner) => (r.source === 'amf'
  ? 'fr:' + normName(owner.name || '') + '|' + keyOf(r)
  : 'us:' + (owner.cik || 'nom:' + normName(owner.name || '')));
export const personKey = personKeyer(companyKey);

// Annuaire : sociétés et déclarants, avec des adresses stables et uniques (collision : suffixe d'identifiant).
export function buildDirectory(rows, { portfolio = { companies: [] }, billionaires = {} } = {}) {
  const byId = new Map(portfolio.companies.map(c => [c.id, c]));
  const companies = new Map();
  const people = new Map();
  const keyOf = companyKeyer(rows);
  const personOf = personKeyer(keyOf);
  for (const r of [...rows].sort(latestFirst)) {
    if (!r.issuer || !r.owners?.length) continue;
    const ck = keyOf(r);
    let company = companies.get(ck);
    if (!company) {
      const tracked = (r.companies || []).map(id => byId.get(id)).find(Boolean) || null;
      company = {
        key: ck, country: r.source === 'amf' ? 'FR' : 'US', source: r.source === 'amf' ? 'amf' : 'sec',
        name: tracked?.name || r.issuer.name || 'Émetteur sans nom', declaredName: r.issuer.name || null,
        ids: { cik: r.issuer.cik || null, lei: r.issuer.lei || null, isin: r.issuer.isin || null, ticker: r.issuer.ticker || null },
        tracked, billionaires: (tracked?.billionaires || []).map(n => billionaires[n]).filter(Boolean),
        rows: [], people: new Set(),
      };
      companies.set(ck, company);
    }
    company.rows.push(r);
    const owner = r.owners[0];
    // Proche d'un dirigeant (personne physique) : ni page ni fiche, opérations visibles sur la page société.
    if (isRelative(owner)) continue;
    const pk = personOf(r, owner);
    let person = people.get(pk);
    if (!person) {
      person = { key: pk, name: owner.name || 'Déclarant sans nom', roles: owner.roles || [], cik: r.source === 'amf' ? null : owner.cik || null,
        personneMorale: owner.personneMorale || null, rows: [], companies: new Set() };
      people.set(pk, person);
    }
    person.rows.push(r);
    person.companies.add(ck);
    company.people.add(pk);
  }
  assignSlugs([...companies.values()], c => slugify(c.name) || 'societe',
    c => (c.ids.cik ? String(Number(c.ids.cik)) : (c.ids.lei || c.key).slice(-6).toLowerCase()));
  assignSlugs([...people.values()], p => slugify(p.name) || 'declarant',
    p => (p.cik ? String(Number(p.cik)) || p.cik : companies.get([...p.companies][0])?.slug || 'x'));
  return { companies, people, keyOf, personOf };
}

function assignSlugs(items, base, suffix) {
  const groups = new Map();
  for (const item of items) {
    const b = base(item);
    if (!groups.has(b)) groups.set(b, []);
    groups.get(b).push(item);
  }
  const taken = new Set();
  for (const [b, list] of [...groups.entries()].sort(([a], [c]) => a.localeCompare(c))) {
    list.sort((x, y) => x.key.localeCompare(y.key));
    for (const [i, item] of list.entries()) {
      let slug = list.length === 1 ? b : b + '-' + suffix(item).replace(/[^a-z0-9-]/g, '');
      if (i > 0 && list.length > 1 && slug === b) slug = b + '-' + (i + 1);
      while (taken.has(slug)) slug += '-' + (i + 1);
      taken.add(slug);
      item.slug = slug;
    }
  }
}

// Opérations d'une page : achats et ventes regroupés par dépôt (prix moyen pondéré), autres opérations à part.
export function operations(rows) {
  const main = aggregateByFiling(rows).sort(latestFirst);
  const others = rows.filter(r => r.direction === 'autre' || r.value === null || r.shares === null).sort(latestFirst);
  return { main, others };
}

export function totals(groups, { sinceMs = -Infinity } = {}) {
  const out = { vente: {}, achat: {}, n: { vente: 0, achat: 0 } };
  for (const g of groups) {
    if (opTime(g) < sinceMs || !(g.direction in out.n)) continue;
    out.n[g.direction]++;
    const cur = currencyOf(g);
    if (cur && typeof g.value === 'number') out[g.direction][cur] = Math.round(((out[g.direction][cur] || 0) + g.value) * 100) / 100;
  }
  return out;
}
const sumText = (bucket, n, noun) => {
  const parts = Object.entries(bucket).map(([cur, v]) => money(v, cur));
  return n === 0 ? `aucun${noun === 'cession' ? 'e' : ''} ${noun}` : `${n} ${noun}${n > 1 ? 's' : ''}${parts.length ? ' pour ' + parts.join(' et ') : ''}`;
};

function flagsOf(r) {
  const out = [];
  if (r.plan10b5_1 === 'note') out.push('plan 10b5-1 indiqué en note');
  else if (r.plan10b5_1 === 'document') out.push('case 10b5-1 cochée');
  const amf = flagText(r.flags).replace(/^ · /, '');
  if (amf) out.push(...amf.split(' · '));
  return out;
}

const capital = t => (t ? t[0].toUpperCase() + t.slice(1) : t);
const officialURL = u => (typeof u === 'string' && /^https:\/\/(www\.sec\.gov|bdif\.amf-france\.org)\//.test(u) ? u : null);
const sourceName = r => (r.source === 'amf' ? 'AMF' : 'SEC');

// ---------------------------------------------------------------- gabarit commun

export function layout({ root, title, description, canonicalPath, body, kicker = 'Actualités financières : qui achète, qui vend' }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonicalPath ? `<meta property="og:title" content="${esc(title)}">\n` : ''}<link rel="stylesheet" href="${root}assets/pages.css">
</head>
<body>
<header class="pg-head"><div class="wrap">
  <a class="logo" href="${root}">Actualites<span>.fr</span></a>
  <span class="tag">${esc(kicker)}</span>
  <nav aria-label="Rubriques"><a href="${root}#wallstreet">Wall Street</a><a href="${root}#scan">Scan en direct</a><a href="${root}lettre/">Lettre du matin</a><a href="${root}societes/">Sociétés</a><a href="${root}dirigeants/">Dirigeants</a><a href="${root}#offre">Offre pro</a></nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer class="pg-foot"><div class="wrap">
  <p><strong>Actualites.fr</strong> · Actualités financières : qui achète, qui vend</p>
  <p>Informations tirées de déclarations réglementaires publiques (SEC, AMF), reprises telles que déclarées et reliées à leur document d’origine. Elles ne constituent ni un conseil en investissement ni une recommandation. Une erreur ? Chaque ligne renvoie au document officiel qui fait foi.</p>
</div></footer>
</body>
</html>
`;
}

function opsTable(groups, { root, dir, showCompany = false, showPerson = true }) {
  const { people, companies } = dir;
  if (!groups.length) return '<p class="muted">Aucune opération de ce type dans les déclarations lues.</p>';
  const head = `<tr><th>Opération</th>${showCompany ? '<th>Société</th>' : ''}${showPerson ? '<th>Déclarant</th>' : ''}<th>Nature</th><th class="num">Titres et prix</th><th class="num">Montant</th><th>Source</th></tr>`;
  const lines = groups.map(g => {
    const cur = currencyOf(g);
    const owner = g.owners?.[0];
    const person = owner && people?.get(dir.personOf(g, owner));
    const company = companies?.get(dir.keyOf(g));
    const when = g.dateDebut && g.dateDebut !== g.date ? `du ${fmtDate(g.dateDebut)} au ${fmtDate(g.date)}` : fmtDate(g.date);
    const several = g.lignes > 1 && typeof g.prixMin === 'number' && typeof g.prixMax === 'number';
    const px = P(g.price, cur, g.currency);
    const qty = typeof g.shares === 'number' ? intFR.format(g.shares) + ' titres' : 'quantité non déclarée';
    const detail = !px ? qty : several
      ? `${qty}<br><span class="muted small">${g.lignes} ordres, prix moyen ${px} (de ${P(g.prixMin, cur, g.currency)} à ${P(g.prixMax, cur, g.currency)})</span>`
      : `${qty}<br><span class="muted small">à ${px}${g.priceIsAverage ? ' (prix moyen)' : ''}</span>`;
    const flags = flagsOf(g).map(f => `<span class="flag">${esc(f)}</span>`).join('');
    const pill = g.direction === 'vente' ? '<span class="pill p-vente">Vente</span>' : g.direction === 'achat' ? '<span class="pill p-achat">Achat</span>' : '';
    const url = officialURL(g.url);
    return `<tr>
<td data-l="Date"><strong>${esc(when)}</strong><br><span class="muted small">déposée le ${esc(fmtDate(g.filingDate))}</span></td>
${showCompany ? `<td data-l="Société">${company ? `<a href="${root}societe/${company.slug}/">${esc(company.name)}</a>` : esc(g.issuer?.name)}</td>` : ''}
${showPerson ? `<td data-l="Déclarant">${person ? `<a href="${root}dirigeant/${person.slug}/">${esc(owner.name)}</a>` : esc(ownerDisplayName(owner))}${owner?.roles?.length ? `<br><span class="muted small">${esc(owner.roles.join(', '))}</span>` : ''}</td>` : ''}
<td data-l="Nature">${pill}${esc(g.codeLabel || '')}${flags ? '<br>' + flags : ''}</td>
<td data-l="Titres" class="num">${detail}</td>
<td data-l="Montant" class="num amt">${M(g.value, cur, g.currency)}</td>
<td data-l="Source">${url ? `<a href="${esc(url)}" rel="nofollow noopener">${sourceName(g)}</a>` : sourceName(g)}</td>
</tr>`;
  });
  return `<div class="tbl"><table><thead>${head}</thead><tbody>${lines.join('\n')}</tbody></table></div>`;
}

function othersTable(rows, { root, dir, limit = 40 }) {
  const { people } = dir;
  if (!rows.length) return '';
  const shown = rows.slice(0, limit);
  const lines = shown.map(r => {
    const owner = r.owners?.[0];
    const person = owner && people?.get(dir.personOf(r, owner));
    const url = officialURL(r.url);
    return `<tr><td data-l="Date">${esc(fmtDate(r.date))}</td><td data-l="Déclarant">${person ? `<a href="${root}dirigeant/${person.slug}/">${esc(owner.name)}</a>` : esc(ownerDisplayName(owner))}</td><td data-l="Nature">${esc(r.codeLabel || r.code || '')}</td><td data-l="Titres" class="num">${typeof r.shares === 'number' ? intFR.format(r.shares) : 'n.d.'}</td><td data-l="Source">${url ? `<a href="${esc(url)}" rel="nofollow noopener">${sourceName(r)}</a>` : sourceName(r)}</td></tr>`;
  });
  return `<h2 class="h2">Autres opérations déclarées</h2>
<p class="muted small">Attributions, exercices d’options, remises d’actions gratuites ou de performance, titres remis pour l’impôt : déclarés, mais ce ne sont ni des achats ni des ventes au sens de ce site.${rows.length > limit ? ` ${limit} plus récentes sur ${rows.length}.` : ''}</p>
<div class="tbl"><table><thead><tr><th>Date</th><th>Déclarant</th><th>Nature</th><th class="num">Titres</th><th>Source</th></tr></thead><tbody>${lines.join('\n')}</tbody></table></div>`;
}

function span(rows) {
  const dates = rows.map(effectiveDate).filter(Boolean).sort();
  return dates.length ? { from: dates[0], to: dates.at(-1) } : null;
}

function summaryBlock(main, nowMs) {
  const t90 = totals(main, { sinceMs: nowMs - 90 * DAY });
  const all = totals(main);
  return `<div class="kpis">
<div><b>${esc(sumText(t90.vente, t90.n.vente, 'cession'))}</b><span>sur 90 jours</span></div>
<div><b>${esc(sumText(t90.achat, t90.n.achat, 'achat'))}</b><span>sur 90 jours</span></div>
<div><b>${esc(sumText(all.vente, all.n.vente, 'cession'))}</b><span>sur tout l’historique lu</span></div>
</div>`;
}

const coverageNote = (rows, source) => {
  const s = span(rows);
  return `<p class="muted small">Historique lu : ${s ? `opérations du ${esc(fmtDate(s.from))} au ${esc(fmtDate(s.to))}` : 'aucune opération'}. ` +
    (source === 'amf'
      ? 'Déclarations des dirigeants publiées par l’AMF (base BDIF) et lues par notre collecte depuis décembre 2026 : les déclarations plus anciennes n’y figurent pas encore.'
      : 'Formulaires 4 déposés à la SEC et lus par notre collecte : la liste peut être incomplète pour les périodes anciennes.') + '</p>';
};

export function companyPage(company, { dir, nowIso, root = '../../' }) {
  const nowMs = Date.parse(nowIso);
  const { main, others } = operations(company.rows);
  const last = main[0] || company.rows[0];
  const ids = [company.ids.ticker && `Symbole ${company.ids.ticker}`, company.ids.isin && `ISIN ${company.ids.isin}`,
    company.ids.lei && `LEI ${company.ids.lei}`, company.ids.cik && `CIK ${Number(company.ids.cik)}`].filter(Boolean);
  const official = company.source === 'amf'
    ? `<a href="https://bdif.amf-france.org/fr" rel="nofollow noopener">Base BDIF de l’AMF</a>`
    : company.ids.cik ? `<a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=${esc(company.ids.cik)}&amp;type=4&amp;dateb=&amp;owner=include&amp;count=40" rel="nofollow noopener">Déclarations sur EDGAR (SEC)</a>` : '';
  const fiches = company.billionaires.length
    ? `<p>Fiche${company.billionaires.length > 1 ? 's' : ''} milliardaire liée${company.billionaires.length > 1 ? 's' : ''} : ${company.billionaires.map(b => `<a href="${esc(b.url)}">${esc(b.name)}</a>`).join(', ')}.</p>` : '';
  const peopleList = [...company.people].map(k => dir.people.get(k)).filter(Boolean)
    .sort((a, b) => latestFirst(a.rows.sort(latestFirst)[0], b.rows.sort(latestFirst)[0]));
  const lastLine = last
    ? `Dernière opération déclarée : ${fmtDate(effectiveDate(last))}, ${ownerDisplayName(last.owners?.[0])}, ${String(last.codeLabel || '').toLowerCase()}${typeof last.value === 'number' ? ' (' + money(last.value, currencyOf(last), last.currency) + ')' : ''}.`
    : '';
  const title = `${company.name} : achats et ventes des dirigeants`;
  const body = `
<p class="crumbs small"><a href="${root}societes/">Sociétés</a> · ${company.country === 'FR' ? 'France' : 'États-Unis'}</p>
<h1>${esc(company.name)} : qui achète, qui vend</h1>
<p class="lead">${esc(lastLine)}</p>
${summaryBlock(main, nowMs)}
<p class="muted small">${ids.map(esc).join(' · ')}${company.declaredName && company.declaredName !== company.name ? ` · Nom déclaré : ${esc(company.declaredName)}` : ''}</p>
${fiches}
<h2 class="h2">Achats et ventes déclarés</h2>
${opsTable(main, { root, dir })}
${othersTable(others, { root, dir })}
<h2 class="h2">Déclarants</h2>
<ul class="people">${peopleList.map(p => `<li><a href="${root}dirigeant/${p.slug}/">${esc(p.name)}</a>${p.roles?.length ? ` <span class="muted small">${esc(p.roles.join(', '))}</span>` : ''}</li>`).join('')}</ul>
${coverageNote(company.rows, company.source)}
<p class="small">${official}</p>
<div class="cta-box"><strong>Être prévenu à la prochaine déclaration sur ${esc(company.name)} ?</strong> La lettre du matin reprend chaque jour ouvré les cessions et les achats déclarés la veille. <a href="${root}lettre/">Lire la dernière lettre</a></div>`;
  return layout({ root, title, description: `${company.name} : cessions et achats d’actions déclarés par les dirigeants, avec montants, prix et documents officiels (${company.source === 'amf' ? 'AMF' : 'SEC'}).`, canonicalPath: `societe/${company.slug}/`, body });
}

export function personPage(person, { dir, nowIso, root = '../../' }) {
  const nowMs = Date.parse(nowIso);
  const { main, others } = operations(person.rows);
  const companies = [...person.companies].map(k => dir.companies.get(k)).filter(Boolean);
  const where = companies.map(c => `<a href="${root}societe/${c.slug}/">${esc(c.name)}</a>`).join(', ');
  const morale = person.personneMorale ? `<p class="muted small">Déclaration faite par une personne liée : ${esc(person.personneMorale)}.</p>` : '';
  const title = `${person.name} : opérations déclarées sur ${companies.map(c => c.name).join(', ')}`;
  const body = `
<p class="crumbs small"><a href="${root}dirigeants/">Dirigeants</a></p>
<h1>${esc(person.name)}</h1>
<p class="lead">${person.roles?.length ? esc(person.roles.join(', ')) + ' · ' : ''}${where}</p>
${morale}
${summaryBlock(main, nowMs)}
<h2 class="h2">Achats et ventes déclarés</h2>
${opsTable(main, { root, dir, showCompany: companies.length > 1, showPerson: false })}
${othersTable(others, { root, dir })}
${coverageNote(person.rows, person.rows[0]?.source === 'amf' ? 'amf' : 'sec')}
<p class="muted small">Seules la fonction et les opérations déclarées publiquement figurent ici. ${person.rows[0]?.source === 'amf'
    ? 'Les déclarations AMF ne comportant pas d’identifiant de personne, cette page regroupe les déclarations faites sous ce nom pour cette société uniquement.'
    : 'Déclarant identifié par son numéro CIK à la SEC.'}</p>`;
  return layout({ root, title, description: `${person.name} : cessions et achats d’actions déclarés, montants, prix et documents officiels.`, canonicalPath: `dirigeant/${person.slug}/`, body });
}

export function companiesIndex(dir, { nowIso, root = '../' }) {
  const nowMs = Date.parse(nowIso);
  const list = [...dir.companies.values()].map(c => {
    const { main } = operations(c.rows);
    return { c, last: [...c.rows].sort(latestFirst)[0], t: totals(main, { sinceMs: nowMs - 90 * DAY }) };
  }).sort((a, b) => latestFirst(a.last, b.last) || a.c.name.localeCompare(b.c.name));
  const section = (country, label) => {
    const items = list.filter(x => x.c.country === country);
    if (!items.length) return '';
    return `<h2 class="h2">${label} <span class="muted small">(${items.length})</span></h2>
<div class="tbl"><table><thead><tr><th>Société</th><th>Dernière opération</th><th class="num">Cessions 90 j</th><th class="num">Achats 90 j</th></tr></thead><tbody>
${items.map(({ c, last, t }) => `<tr><td data-l="Société"><a href="${root}societe/${c.slug}/">${esc(c.name)}</a></td><td data-l="Dernière">${esc(fmtDate(effectiveDate(last)))}</td><td data-l="Cessions" class="num">${esc(sumText(t.vente, t.n.vente, 'cession'))}</td><td data-l="Achats" class="num">${esc(sumText(t.achat, t.n.achat, 'achat'))}</td></tr>`).join('\n')}
</tbody></table></div>`;
  };
  const body = `<h1>Sociétés</h1>
<p class="lead">Toutes les sociétés dont nous avons lu au moins une déclaration de dirigeant, de la plus récemment active à la plus ancienne.</p>
${section('FR', 'France (AMF)')}
${section('US', 'États-Unis (SEC)')}`;
  return layout({ root, title: 'Sociétés : achats et ventes des dirigeants', description: 'Annuaire des sociétés françaises et américaines dont les dirigeants ont déclaré des opérations sur leurs titres.', canonicalPath: 'societes/', body });
}

export function peopleIndex(dir, { root = '../' }) {
  const list = [...dir.people.values()].map(p => ({ p, last: [...p.rows].sort(latestFirst)[0] }))
    .sort((a, b) => latestFirst(a.last, b.last) || a.p.name.localeCompare(b.p.name));
  const body = `<h1>Dirigeants et déclarants</h1>
<p class="lead">Les personnes (et personnes liées) ayant déclaré une opération sur les titres de leur société, de la plus récente à la plus ancienne.</p>
<div class="tbl"><table><thead><tr><th>Déclarant</th><th>Société</th><th>Dernière opération</th></tr></thead><tbody>
${list.map(({ p, last }) => {
    const c = dir.companies.get(dir.keyOf(last));
    return `<tr><td data-l="Déclarant"><a href="${root}dirigeant/${p.slug}/">${esc(p.name)}</a></td><td data-l="Société">${c ? `<a href="${root}societe/${c.slug}/">${esc(c.name)}</a>` : ''}</td><td data-l="Dernière">${esc(fmtDate(effectiveDate(last)))} · ${esc(last?.codeLabel || '')}</td></tr>`;
  }).join('\n')}
</tbody></table></div>`;
  return layout({ root, title: 'Dirigeants : opérations déclarées', description: 'Annuaire des dirigeants et personnes liées ayant déclaré des opérations sur les titres de leur société.', canonicalPath: 'dirigeants/', body });
}

// ---------------------------------------------------------------- lettre du matin

// Horloge de Paris (heure légale) à partir d'un instant UTC.
export function parisClock(nowIso) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(new Date(nowIso)).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: parts.weekday };
}

const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const weekdayOf = day => new Date(day + 'T00:00:00Z').getUTCDay();

// Lettre datée du jour J (jour ouvré) : déclarations publiées depuis le jour ouvré précédent jusqu'à la veille
// incluse. Lundi : vendredi, samedi et dimanche. Mardi : lundi.
export function letterWindow(day) {
  if ([0, 6].includes(weekdayOf(day))) return null;
  let from = addDays(day, -1);
  while ([0, 6].includes(weekdayOf(from))) from = addDays(from, -1);
  return { from, to: addDays(day, -1) };
}

const publishedOn = r => (r.filingDate || '').slice(0, 10);

// Regroupe les dépôts d'un même déclarant, sur une même société et dans le même sens (montants additionnés,
// prix moyen pondéré recalculé, prix extrêmes et période conservés, liens vers chaque document).
export function byDeclarant(groups, keyOf = companyKey, personOf = personKey) {
  const out = new Map();
  for (const g of groups) {
    const owner = g.owners?.[0];
    const key = keyOf(g) + '|' + (owner ? personOf(g, owner) : '') + '|' + g.direction + '|' + (currencyOf(g) || g.currency);
    const cur = out.get(key);
    if (!cur) { out.set(key, { ...g, declarations: 1, urls: [g.url], flags: [...(g.flags || [])] }); continue; }
    cur.declarations++;
    cur.urls.push(g.url);
    cur.lignes = (cur.lignes || 1) + (g.lignes || 1);
    cur.shares = Math.round((cur.shares + g.shares) * 10_000) / 10_000;
    cur.value = Math.round((cur.value + g.value) * 100) / 100;
    cur.price = cur.shares > 0 ? Math.round((cur.value / cur.shares) * 10_000) / 10_000 : cur.price;
    cur.priceIsAverage = true;
    cur.prixMin = Math.min(cur.prixMin ?? cur.price, g.prixMin ?? g.price);
    cur.prixMax = Math.max(cur.prixMax ?? cur.price, g.prixMax ?? g.price);
    const starts = [cur.dateDebut || cur.date, g.dateDebut || g.date].filter(Boolean).sort();
    const ends = [cur.date, g.date].filter(Boolean).sort();
    cur.dateDebut = starts[0] || null;
    cur.date = ends.at(-1) || null;
    cur.flags = [...new Set([...cur.flags, ...(g.flags || [])])];
  }
  return [...out.values()];
}

export function letterData(rows, { day, nowIso, sources = {}, limit = 12 }) {
  const window = letterWindow(day);
  if (!window) return null;
  const inWin = rows.filter(r => { const d = publishedOn(r); return d >= window.from && d <= window.to; });
  const fr = inWin.filter(r => r.source === 'amf');
  const us = inWin.filter(r => r.source !== 'amf');
  const byValue = (a, b) => (b.value || 0) - (a.value || 0);
  const keyOf = companyKeyer(rows);
  const personOf = personKeyer(keyOf);
  // Un même déclarant qui dépose plusieurs déclarations sur la période (ex. une cession par jour) : une seule ligne.
  const pick = (list, dir) => byDeclarant(aggregateByFiling(list).filter(g => g.direction === dir), keyOf, personOf).sort(byValue);
  const keep = g => ({
    id: g.id, source: g.source === 'amf' ? 'amf' : 'sec', accession: g.accession, url: officialURL(g.url), date: g.date, dateDebut: g.dateDebut || null,
    filingDate: g.filingDate, issuer: g.issuer, owners: (g.owners || []).slice(0, 2).map(o => ({ cik: o.cik, name: o.name, roles: o.roles })),
    codeLabel: g.codeLabel, direction: g.direction, shares: g.shares, price: g.price, priceIsAverage: g.priceIsAverage, value: g.value,
    currency: g.currency || null, lignes: g.lignes || 1, prixMin: g.prixMin ?? null, prixMax: g.prixMax ?? null, flags: g.flags || [],
    plan10b5_1: g.plan10b5_1 || null, companies: g.companies || [],
    declarations: g.declarations || 1, urls: (g.urls || [g.url]).map(officialURL).filter(Boolean).slice(0, 12),
  });
  const frSales = pick(fr, 'vente');
  const frBuys = pick(fr, 'achat');
  const usSales = pick(us, 'vente');
  const usBuys = pick(us, 'achat');
  return {
    date: day,
    periode: window,
    genereeLe: nowIso,
    france: {
      declarations: new Set(fr.map(r => r.accession)).size,
      cessions: frSales.slice(0, limit).map(keep), cessionsTotal: frSales.length,
      achats: frBuys.slice(0, limit).map(keep), achatsTotal: frBuys.length,
      tardives: aggregateByFiling(fr.filter(r => r.flags?.some(f => f.startsWith('tardive:')))).sort(byValue).slice(0, limit).map(keep),
      remises: new Set(fr.filter(r => /Remise d.actions gratuites/.test(r.codeLabel || '')).map(r => r.accession)).size,
    },
    etatsUnis: {
      documents: new Set(us.map(r => r.accession)).size,
      ventes: usSales.slice(0, limit).map(keep), ventesTotal: usSales.length,
      achats: usBuys.slice(0, limit).map(keep), achatsTotal: usBuys.length,
    },
    sources,
  };
}

function letterItem(g, { root, dir }) {
  const cur = currencyOf(g);
  const owner = g.owners?.[0];
  const company = dir?.companies.get(dir.keyOf(g));
  const person = owner && dir?.people.get(dir.personOf(g, owner));
  const name = company ? `<a href="${root}societe/${company.slug}/">${esc(company.name)}</a>` : esc(g.issuer?.name || 'Émetteur inconnu');
  const who = person ? `<a href="${root}dirigeant/${person.slug}/">${esc(owner.name)}</a>` : esc(ownerDisplayName(owner));
  const role = owner?.roles?.length ? ` (${esc(owner.roles.join(', '))})` : '';
  const qty = typeof g.shares === 'number' ? intFR.format(g.shares) + ' titres' : 'quantité non déclarée';
  const px = price(g.price, cur, g.currency);
  const pxText = !px ? '' : g.lignes > 1 && typeof g.prixMin === 'number'
    ? ` en ${g.lignes} ordres, prix moyen ${px} (de ${price(g.prixMin, cur, g.currency)} à ${price(g.prixMax, cur, g.currency)})`
    : ` à ${px}${g.priceIsAverage ? ' (prix moyen)' : ''}`;
  const when = g.dateDebut && g.dateDebut !== g.date ? `opérations du ${fmtDate(g.dateDebut)} au ${fmtDate(g.date)}` : `opération du ${fmtDate(g.date)}`;
  const flags = flagsOf(g);
  const urls = (g.urls?.length ? g.urls : [g.url]).map(officialURL).filter(Boolean);
  const src = g.source === 'amf' ? 'AMF' : 'SEC';
  const docs = urls.length > 1
    ? `Documents ${src} : ${urls.map((u, i) => `<a href="${esc(u)}" rel="nofollow noopener">${i + 1}</a>`).join(' · ')}`
    : urls.length ? `<a href="${esc(urls[0])}" rel="nofollow noopener">Document ${src}</a>` : '';
  const several = g.declarations > 1 ? ` en ${g.declarations} déclarations` : '';
  return `<li><p class="li-h"><strong>${name}</strong> · <span class="amt">${M(g.value, cur, g.currency)}</span></p>
<p>${who}${role} : ${esc(String(g.codeLabel || '').toLowerCase())}${esc(several)}, ${esc(qty)}${esc(pxText)}. ${esc(capital(when))}.${flags.length ? ' <span class="muted">' + esc(capital(flags.join(' · '))) + '.</span>' : ''} ${docs}</p></li>`;
}

function letterList(items, total, label, ctx) {
  if (!items.length) return `<p class="muted">${esc(label)} : aucune déclaration publiée sur la période.</p>`;
  return `<ol class="letter">${items.map(g => letterItem(g, ctx)).join('\n')}</ol>${total > items.length ? `<p class="muted small">${items.length} plus importantes sur ${total}.</p>` : ''}`;
}

function letterBody(letter, { root, dir, archive = [], crumbs = true }) {
  const p = letter.periode;
  const period = p.from === p.to ? `publiées le ${fmtDate(p.from)}` : `publiées du ${fmtDate(p.from)} au ${fmtDate(p.to)}`;
  const ctx = { root, dir };
  const fr = letter.france;
  const us = letter.etatsUnis;
  const top = [us.ventes[0], fr.cessions[0], us.achats[0] || fr.achats[0]].filter(Boolean);
  const idx = archive.indexOf(letter.date);
  const prev = idx >= 0 ? archive[idx + 1] : null;
  const next = idx > 0 ? archive[idx - 1] : null;
  const late = Object.entries(letter.sources || {}).filter(([, s]) => s?.enRetard)
    .map(([id, s]) => `${id === 'amf' ? 'AMF' : 'SEC'} (dernier succès ${s.dernierSucces ? fmtDate(s.dernierSucces) : 'inconnu'})`);
  return `
${crumbs ? `<p class="crumbs small"><a href="${root}lettre/">Lettre du matin</a> · archive</p>\n` : ''}<h1>Lettre du ${esc(fmtDate(letter.date))}</h1>
<p class="lead">Les cessions et les achats d’actions déclarés par les dirigeants, ${esc(period)}. ${fr.declarations} déclaration${fr.declarations > 1 ? 's' : ''} AMF et ${us.documents} formulaire${us.documents > 1 ? 's' : ''} 4 SEC lus.</p>
${letter.apercu ? `<p class="warn">Aperçu : lettre non encore arrêtée, construite le ${esc(fmtDate(letter.genereeLe))} avec les déclarations déjà publiées. La version définitive est arrêtée le ${esc(fmtDate(letter.date))} à 6 h (heure de Paris).</p>` : ''}
${late.length ? `<p class="warn">Collecte incomplète au moment d’arrêter la lettre : ${esc(late.join(', '))}. Des déclarations de la période peuvent manquer.</p>` : ''}
${top.length ? `<div class="cta-box"><strong>À retenir</strong><ol class="letter">${top.map(g => letterItem(g, ctx)).join('\n')}</ol></div>` : ''}
<h2 class="h2">Wall Street · ventes</h2>
${letterList(us.ventes, us.ventesTotal, 'Ventes', ctx)}
<h2 class="h2">Wall Street · achats</h2>
${letterList(us.achats, us.achatsTotal, 'Achats', ctx)}
<h2 class="h2">Paris · cessions</h2>
${letterList(fr.cessions, fr.cessionsTotal, 'Cessions', ctx)}
<h2 class="h2">Paris · achats et souscriptions</h2>
${letterList(fr.achats, fr.achatsTotal, 'Achats', ctx)}
${fr.tardives.length ? `<h2 class="h2">Paris · déclarations tardives</h2>
<p class="muted small">Plus de 3 jours ouvrés entre l’opération et sa réception par l’AMF (règlement MAR, art. 19).</p>
<ol class="letter">${fr.tardives.map(g => letterItem(g, ctx)).join('\n')}</ol>` : ''}
${fr.remises ? `<p class="muted small">${fr.remises} déclaration${fr.remises > 1 ? 's' : ''} de remise d’actions gratuites ou de performance sur la période : ce ne sont pas des achats, elles ne figurent pas ci-dessus.</p>` : ''}
<p class="muted small">Méthode : achat = acquisition ou souscription payée (code P à la SEC) ; vente = cession (code S). Ordres d’un même dépôt regroupés, prix moyen pondéré calculé. Montants tels que déclarés, sans conversion de devise. Lettre arrêtée le ${esc(fmtDate(letter.genereeLe))} ; les déclarations publiées plus tard figureront dans la lettre suivante.</p>
<p class="nav-letters">${prev ? `<a href="${root}lettre/${prev}/">Lettre précédente</a>` : ''}${prev && next ? ' · ' : ''}${next ? `<a href="${root}lettre/${next}/">Lettre suivante</a>` : ''}</p>`;
}

export function letterPage(letter, { root = '../../', dir = null, archive = [] } = {}) {
  const p = letter.periode;
  const period = p.from === p.to ? `publiées le ${fmtDate(p.from)}` : `publiées du ${fmtDate(p.from)} au ${fmtDate(p.to)}`;
  return layout({ root, title: `Lettre du matin du ${fmtDate(letter.date)} · qui achète, qui vend`, description: `Cessions et achats d’actions déclarés par les dirigeants, ${period}.`,
    canonicalPath: `lettre/${letter.date}/`, body: letterBody(letter, { root, dir, archive }), kicker: 'Actualités financières : la lettre du matin' });
}

// Version texte (Markdown) pour un outil d'envoi : mêmes données, liens officiels.
export function letterMarkdown(letter) {
  const line = g => {
    const cur = currencyOf(g);
    const owner = g.owners?.[0];
    const px = price(g.price, cur, g.currency);
    const flags = flagsOf(g);
    const urls = (g.urls?.length ? g.urls : [g.url]).map(officialURL).filter(Boolean);
    const when = g.dateDebut && g.dateDebut !== g.date ? `opérations du ${fmtDate(g.dateDebut)} au ${fmtDate(g.date)}` : `opération du ${fmtDate(g.date)}`;
    return `- **${g.issuer?.name || 'Émetteur inconnu'}** · ${money(g.value, cur, g.currency)} · ${ownerDisplayName(owner)}${owner?.roles?.length ? ' (' + owner.roles.join(', ') + ')' : ''} : ${String(g.codeLabel || '').toLowerCase()}${g.declarations > 1 ? ` en ${g.declarations} déclarations` : ''}, ${typeof g.shares === 'number' ? intFR.format(g.shares) + ' titres' : 'quantité non déclarée'}${px ? (g.lignes > 1 ? `, prix moyen ${px}` : ` à ${px}`) : ''}, ${when}.${flags.length ? ' ' + capital(flags.join(' · ')) + '.' : ''}${urls.map((u, i) => ` [Document${urls.length > 1 ? ' ' + (i + 1) : ''}](${u})`).join('')}`;
  };
  const block = (title, items) => [`## ${title}`, '', ...(items.length ? items.map(line) : ['Aucune déclaration publiée sur la période.']), ''];
  const p = letter.periode;
  return [
    `# Lettre du matin du ${fmtDate(letter.date)}`, '',
    `Déclarations ${p.from === p.to ? 'publiées le ' + fmtDate(p.from) : `publiées du ${fmtDate(p.from)} au ${fmtDate(p.to)}`}.`, '',
    ...block('Wall Street · ventes', letter.etatsUnis.ventes),
    ...block('Wall Street · achats', letter.etatsUnis.achats),
    ...block('Paris · cessions', letter.france.cessions),
    ...block('Paris · achats et souscriptions', letter.france.achats),
    'Informations tirées de déclarations réglementaires publiques (SEC, AMF). Ni conseil en investissement ni recommandation.', '',
  ].join('\n');
}

export function lettersIndex(letters, { root = '../', dir = null } = {}) {
  if (!letters.length) {
    return layout({ root, title: 'Lettre du matin', description: 'Chaque jour ouvré, les cessions et achats d’actions déclarés par les dirigeants la veille.', kicker: 'Actualités financières : la lettre du matin',
      body: '<h1>Lettre du matin</h1><p class="lead">La première lettre sera arrêtée au prochain jour ouvré, à 6 h (heure de Paris), à partir des déclarations publiées la veille.</p>' });
  }
  const body = `${letterBody(letters[0], { root, dir, archive: letters.map(l => l.date), crumbs: false })}
<h2 class="h2">Archive</h2>
<ul class="people">${letters.map(l => `<li><a href="${root}lettre/${l.date}/">Lettre du ${esc(fmtDate(l.date))}</a> <span class="muted small">${l.france.cessionsTotal + l.etatsUnis.ventesTotal} cessions, ${l.france.achatsTotal + l.etatsUnis.achatsTotal} achats</span></li>`).join('')}</ul>`;
  return layout({ root, title: 'Lettre du matin · qui achète, qui vend', description: 'Chaque jour ouvré, les cessions et achats d’actions déclarés par les dirigeants la veille, en France et aux États-Unis.', canonicalPath: 'lettre/', body, kicker: 'Actualités financières : la lettre du matin' });
}

// Génère toutes les pages : { chemin relatif : contenu }.
export function buildPages({ rows, letters = [], portfolio, billionaires, nowIso }) {
  const dir = buildDirectory(rows.map(r => normalizeInsiderRow({ ...r })), { portfolio, billionaires });
  const files = {};
  for (const c of dir.companies.values()) files[`societe/${c.slug}/index.html`] = companyPage(c, { dir, nowIso });
  for (const p of dir.people.values()) files[`dirigeant/${p.slug}/index.html`] = personPage(p, { dir, nowIso });
  files['societes/index.html'] = companiesIndex(dir, { nowIso });
  files['dirigeants/index.html'] = peopleIndex(dir, {});
  const sorted = [...letters].sort((a, b) => b.date.localeCompare(a.date));
  const archive = sorted.map(l => l.date);
  for (const l of sorted) {
    files[`lettre/${l.date}/index.html`] = letterPage(l, { dir, archive });
    files[`lettre/${l.date}/lettre.md`] = letterMarkdown(l);
  }
  files['lettre/index.html'] = lettersIndex(sorted, { dir });
  // Correspondance clé → adresse, pour relier la home et le Radar aux pages.
  files['societes/index.json'] = JSON.stringify({
    generatedAt: nowIso,
    societes: Object.fromEntries([...dir.companies.values()].map(c => [c.key, c.slug])),
    dirigeants: Object.fromEntries([...dir.people.values()].map(p => [p.key, p.slug])),
  });
  return { files, stats: { societes: dir.companies.size, dirigeants: dir.people.size, lettres: sorted.length } };
}

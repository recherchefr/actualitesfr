// Vues publiques générées à partir de l'état : JSON pour l'interface, bulletin de veille
// (HTML imprimable et Markdown) et flux Atom d'alertes. Aucun texte généré par IA :
// chaque ligne provient d'un enregistrement daté et relié à sa source.
import { CATEGORY_LABELS, ITEM_LABELS, filingTitle } from './signals.mjs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const dateFR = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFR = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
export const fmtDate = iso => (iso ? dateFR.format(new Date(iso)) : 'date inconnue');
const usdFR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const priceUSD = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const intFR = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
export const fmtUSD = v => (typeof v === 'number' ? usdFR.format(v) : 'n.d.');
const eurFR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eurPriceFR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const fmtMoney = (v, currency) => (typeof v !== 'number' ? 'n.d.' : currency === 'EUR' ? eurFR.format(v) : usdFR.format(v));

// Repères AMF lisibles (voir lib/amf.mjs).
export function flagText(flags = []) {
  const out = [];
  for (const f of flags || []) {
    if (f === 'lie_plan') out.push('liée à un plan d’actions gratuites ou de performance');
    else if (f === 'hors_marche') out.push('hors marché');
    else if (f === 'aller_retour') out.push('aller-retour du même jour');
    else if (f.startsWith('tardive:')) out.push(`déclarée ${f.slice(8)} jours ouvrés après l’opération (délai légal : 3)`);
    else if (f.startsWith('instrument:')) out.push('instrument : ' + f.slice(11));
    else if (f === 'vente_impot') out.push('vente pour régler l’impôt (sell-to-cover)');
    else if (f === 'date_posterieure') out.push('date d’opération déclarée postérieure à la déclaration : erreur probable du déclarant, voir le document');
  }
  return out.length ? ' · ' + out.join(' · ') : '';
}

// Personne étroitement liée qui est une personne physique (« Ella X personne liée à David X ») : son nom n'est pas
// repris, seul son rattachement au dirigeant l'est. Les personnes morales liées gardent leur dénomination.
const RELATIVE = /^(.*?)\s+personne\s+(?:étroitement\s+)?li[ée]e\s+à\s+(.+)$/i;
export const isRelative = owner => RELATIVE.test(owner?.name || '');
export function ownerDisplayName(owner) {
  const m = RELATIVE.exec(owner?.name || '');
  return m ? 'Personne liée à ' + m[2].trim() : owner?.name || 'Déclarant inconnu';
}

const PLAN_LABELS = { note: 'plan 10b5-1 indiqué en note', document: 'case 10b5-1 cochée sur le formulaire' };

// Une ligne lisible par transaction de dirigeant : qui, quoi, combien, à quel prix, quand, source.
export function insiderLine(t) {
  const owner = t.owners?.[0];
  const who = owner ? `${ownerDisplayName(owner)}${owner.roles?.length ? ' (' + owner.roles.join(', ') + ')' : ''}` : 'Déclarant inconnu';
  const issuer = `${t.issuer?.name || 'Émetteur inconnu'}${t.issuer?.ticker ? ' (' + t.issuer.ticker + ')' : ''}`;
  const eur = t.currency === 'EUR';
  const priceFR = eur ? eurPriceFR : priceUSD;
  const qty = typeof t.shares === 'number' ? intFR.format(t.shares) + ' titres' : 'quantité non déclarée';
  const several = t.lignes > 1 && typeof t.prixMin === 'number' && typeof t.prixMax === 'number';
  const px = !(typeof t.price === 'number' && t.price > 0) ? ''
    : several ? ` en ${t.lignes} ordres, prix moyen ${priceFR.format(t.price)} (de ${priceFR.format(t.prixMin)} à ${priceFR.format(t.prixMax)})`
    : ' à ' + priceFR.format(t.price) + (t.priceIsAverage ? ' (prix moyen)' : '');
  const plan = (PLAN_LABELS[t.plan10b5_1] ? ' · ' + PLAN_LABELS[t.plan10b5_1] : '') + flagText(t.flags);
  return {
    when: t.dateDebut && t.dateDebut !== t.date
      ? `opérations du ${fmtDate(t.dateDebut)} au ${fmtDate(t.date)}, déposées le ${fmtDate(t.filingDate)}`
      : `opération du ${fmtDate(t.date)}, déposée le ${fmtDate(t.filingDate)}`,
    issuer, who, what: `${t.codeLabel} : ${qty}${px}`, value: fmtMoney(t.value, eur ? 'EUR' : 'USD'), plan, url: t.url,
  };
}
export const fmtDateTime = iso => (iso ? dateTimeFR.format(new Date(iso)) + ' UTC' : 'date inconnue');

const filingTime = f => Date.parse(f.acceptedAt || f.filingDate + 'T00:00:00Z');
const mediaTime = m => Date.parse(m.seenAt || m.firstSeen);

export function buildView({ state, portfolio, billionaires, sources, nowIso, run }) {
  const now = Date.parse(nowIso);
  const filings = Object.values(state.filings);
  const media = Object.values(state.media);
  const companies = portfolio.companies.map(company => {
    const own = filings.filter(f => f.companies?.includes(company.id)).sort((a, b) => filingTime(b) - filingTime(a));
    const articles = media.filter(m => m.companies?.includes(company.id)).sort((a, b) => mediaTime(b) - mediaTime(a));
    const identity = state.identities[company.id] || {};
    return {
      id: company.id,
      name: company.name,
      sector: company.sector,
      country: company.country,
      billionaires: (company.billionaires || []).map(name => billionaires[name]).filter(Boolean),
      identity: {
        lei: identity.lei || { status: 'non_verifie' },
        sec: company.cik ? identity.sec || { status: 'non_verifie' } : { status: 'non_applicable' },
      },
      filings: own.slice(0, 15).map(f => ({ ...f, title: filingTitle(f) })),
      filings7d: own.filter(f => now - filingTime(f) <= 7 * DAY).length,
      coverage: state.volumes[company.id] || { signal: 'indisponible' },
      social: Object.values(state.social || {})
        .filter(p => p.companies?.includes(company.id))
        .sort((a, b) => Date.parse(b.createdAt || b.firstSeen) - Date.parse(a.createdAt || a.firstSeen))
        .slice(0, 10),
      media: {
        collected24h: articles.filter(m => now - mediaTime(m) <= DAY).length,
        lastCheckedAt: state.sourceHealth['gdelt:' + company.id]?.lastSuccess || null,
        articles: articles.slice(0, 25),
      },
    };
  });
  return {
    product: 'Actualites.fr Intelligence · Radar entreprises',
    generatedAt: nowIso,
    run,
    sourceHealth: state.sourceHealth,
    sources,
    disclaimer: 'Liens médias issus des métadonnées GDELT : non vérifiés, droits des articles distincts. ' +
      'Documents SEC : documents officiels déposés, non commentés. Aucun conseil en investissement.',
    companies,
  };
}

function bulletinData(view) {
  const now = Date.parse(view.generatedAt);
  const recentFilings = view.companies.flatMap(c => c.filings
    .filter(f => now - filingTime(f) <= 7 * DAY)
    .map(f => ({ company: c, filing: f })))
    .sort((a, b) => filingTime(b.filing) - filingTime(a.filing));
  const coverage = view.companies
    .filter(c => typeof c.coverage.last24h === 'number')
    .sort((a, b) => (b.coverage.ratio ?? 0) - (a.coverage.ratio ?? 0));
  const alerts = view.companies.filter(c => ['pic', 'hausse'].includes(c.coverage.signal));
  const insiders = view.insiders || { achats: [], ventes: [], groupes: [], fenetreJours: 7 };
  return { now, recentFilings, coverage, alerts, insiders };
}

const SIGNAL_LABELS = {
  pic: 'Pic de couverture',
  hausse: 'Hausse de couverture',
  stable: 'Couverture habituelle',
  baisse: 'Baisse de couverture',
  historique_insuffisant: 'Historique insuffisant',
  indisponible: 'Indisponible',
};
export const signalLabel = s => SIGNAL_LABELS[s] || SIGNAL_LABELS.indisponible;

export function bulletinMarkdown(view) {
  const { recentFilings, coverage, alerts, insiders } = bulletinData(view);
  const lines = [
    `# Bulletin de veille Actualites.fr Intelligence`,
    ``,
    `Données arrêtées au ${fmtDateTime(view.generatedAt)}. Portefeuille suivi : ${view.companies.length} entreprises liées aux fiches milliardaires.`,
    ``,
    `## Points d’attention`,
    ``,
    `- Documents officiels SEC déposés sur 7 jours : ${recentFilings.length}`,
    `- Entreprises en hausse ou pic de couverture médiatique : ${alerts.length ? alerts.map(c => c.name).join(', ') : 'aucune'}`,
    ``,
  ];
  lines.push(`## Qui achète, qui vend (dirigeants américains, ${insiders.fenetreJours} jours)`, '');
  for (const [title, rows] of [['Plus gros achats (code P)', insiders.achats], ['Plus grosses ventes (code S)', insiders.ventes]]) {
    lines.push(`### ${title}`, '');
    if (!rows.length) lines.push('Aucune opération collectée sur la période.');
    for (const t of rows.slice(0, 10)) {
      const l = insiderLine(t);
      lines.push(`- **${l.value}** · ${l.issuer} · ${l.who} · ${l.what} · ${l.when}${l.plan} · [dépôt SEC](${l.url})`);
    }
    lines.push('');
  }
  const fr = insiders.france;
  if (fr) {
    lines.push(`## Qui achète, qui vend (dirigeants en France, AMF, ${insiders.fenetreJours} jours)`, '');
    for (const [title, rows] of [['Plus grosses cessions', fr.ventes], ['Achats et souscriptions', fr.achats], ['Déclarations tardives (30 jours)', fr.tardives]]) {
      lines.push(`### ${title}`, '');
      if (!rows.length) lines.push('Aucune déclaration collectée sur la période.');
      for (const t of rows.slice(0, 10)) {
        const l = insiderLine(t);
        lines.push(`- **${l.value}** · ${l.issuer} · ${l.who} · ${l.what} · ${l.when}${l.plan} · [déclaration AMF](${l.url})`);
      }
      lines.push('');
    }
    if (fr.methode) lines.push(fr.methode, '');
  }
  if (insiders.groupes.length) {
    lines.push('### Achats groupés (au moins deux dirigeants, 14 jours)', '');
    for (const g of insiders.groupes.slice(0, 10)) lines.push(`- ${g.issuer.name}${g.issuer.ticker ? ' (' + g.issuer.ticker + ')' : ''} · ${g.owners.length} déclarants · ${fmtUSD(g.value)} · du ${fmtDate(g.from)} au ${fmtDate(g.to)}`);
    lines.push('');
  }
  lines.push(`## Documents officiels des 7 derniers jours (SEC EDGAR)`, ``);
  if (!recentFilings.length) lines.push('Aucun document collecté sur la période.', '');
  for (const { company, filing } of recentFilings) {
    lines.push(`- ${fmtDate(filing.acceptedAt || filing.filingDate)} · ${company.name} · ${filing.title} · [document](${filing.url})`);
  }
  lines.push('', '## Couverture médiatique (GDELT, dernières 24 h)', '', '| Entreprise | Articles 24 h | Moyenne quotidienne 6 j | Rapport | Signal |', '|---|---|---|---|---|');
  for (const c of coverage) {
    lines.push(`| ${c.name} | ${c.coverage.last24h} | ${c.coverage.dailyAverage ?? 'n.d.'} | ${c.coverage.ratio ?? 'n.d.'} | ${signalLabel(c.coverage.signal)} |`);
  }
  lines.push('', '## Sélection de liens médias (non vérifiés)', '');
  for (const c of view.companies) {
    const top = c.media.articles.slice(0, 3);
    if (!top.length) continue;
    lines.push(`### ${c.name}`, '');
    for (const a of top) lines.push(`- ${a.title} (${a.domain}, ${fmtDateTime(a.seenAt)}) [lien](${a.url})`);
    lines.push('');
  }
  lines.push('## Méthode et limites', '', view.disclaimer,
    insiders.methode || '', 'Sources : GDELT Project (https://www.gdeltproject.org/), SEC EDGAR, GLEIF (licence CC0).', '');
  return lines.join('\n');
}

export function bulletinHTML(view) {
  const { recentFilings, coverage, alerts, insiders } = bulletinData(view);
  const insiderTable = rows => rows.length
    ? `<table><thead><tr><th>Valeur</th><th>Émetteur</th><th>Déclarant</th><th>Opération</th><th>Dates</th><th>Source</th></tr></thead><tbody>${rows.slice(0, 15).map(t => {
      const l = insiderLine(t);
      return `<tr><td><b>${esc(l.value)}</b></td><td>${esc(l.issuer)}</td><td>${esc(l.who)}</td><td>${esc(l.what + l.plan)}</td><td>${esc(l.when)}</td><td><a href="${esc(l.url)}">${t.source === 'amf' ? 'déclaration AMF' : 'dépôt SEC'}</a></td></tr>`;
    }).join('')}</tbody></table>`
    : '<p>Aucune opération collectée sur la période.</p>';
  const groupRows = insiders.groupes.slice(0, 10).map(g =>
    `<li>${esc(g.issuer.name)}${g.issuer.ticker ? ' (' + esc(g.issuer.ticker) + ')' : ''} · ${g.owners.length} déclarants (${esc(g.owners.join(', '))}) · ${esc(fmtUSD(g.value))} · du ${esc(fmtDate(g.from))} au ${esc(fmtDate(g.to))}</li>`).join('');
  const filingsRows = recentFilings.map(({ company, filing }) =>
    `<tr><td>${esc(fmtDate(filing.acceptedAt || filing.filingDate))}</td><td>${esc(company.name)}</td><td>${esc(filing.title)}</td><td><a href="${esc(filing.url)}">document</a></td></tr>`).join('');
  const coverageRows = coverage.map(c =>
    `<tr><td>${esc(c.name)}</td><td>${esc(c.coverage.last24h)}</td><td>${esc(c.coverage.dailyAverage ?? 'n.d.')}</td><td>${esc(c.coverage.ratio ?? 'n.d.')}</td><td>${esc(signalLabel(c.coverage.signal))}</td></tr>`).join('');
  const mediaBlocks = view.companies.filter(c => c.media.articles.length).map(c =>
    `<h3>${esc(c.name)}</h3><ul>${c.media.articles.slice(0, 3).map(a =>
      `<li><a href="${esc(a.url)}">${esc(a.title)}</a> <span class="m">${esc(a.domain)} · ${esc(fmtDateTime(a.seenAt))}</span></li>`).join('')}</ul>`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Bulletin de veille · Actualites.fr Intelligence</title>
<style>body{font:15px/1.55 Inter,system-ui,sans-serif;color:#1d0f16;background:#fffdf8;max-width:960px;margin:0 auto;padding:32px 20px}
h1,h2,h3{font-family:"Bodoni Moda",Georgia,serif;color:#5a1230}h1{font-size:30px;margin:0 0 4px}h2{margin-top:34px;border-bottom:2px solid #b8892d;padding-bottom:4px}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #e2d7c4;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f6f1e7}.m{color:#6d5a60;font-size:13px}.k{display:flex;gap:16px;flex-wrap:wrap}.k div{background:#f6f1e7;border-left:4px solid #0e5a5c;padding:10px 14px}
.k b{display:block;font-size:24px}footer{margin-top:40px;font-size:13px;color:#6d5a60}a{color:#0e5a5c}@media print{a{color:inherit}}</style></head><body>
<p class="m">ACTUALITES.FR INTELLIGENCE · BULLETIN DE VEILLE</p><h1>Entreprises et grandes fortunes</h1>
<p class="m">Données arrêtées au ${esc(fmtDateTime(view.generatedAt))} · ${view.companies.length} entreprises suivies</p>
<div class="k"><div><b>${insiders.achats.length + insiders.ventes.length}</b>achats et ventes de dirigeants classés</div><div><b>${recentFilings.length}</b>documents officiels SEC sur 7 jours</div><div><b>${alerts.length}</b>hausses ou pics de couverture</div></div>
<h2>Qui achète, qui vend</h2><p class="m">Dirigeants et actionnaires de plus de 10 % des sociétés américaines, formulaires 4 des ${esc(insiders.fenetreJours)} derniers jours. ${esc(insiders.methode || '')}</p>
<h3>Plus gros achats</h3>${insiderTable(insiders.achats)}<h3>Plus grosses ventes</h3>${insiderTable(insiders.ventes)}${groupRows ? `<h3>Achats groupés</h3><ul>${groupRows}</ul>` : ''}
${insiders.france ? `<h2>Qui achète, qui vend en France</h2><p class="m">Déclarations des dirigeants publiées par l’AMF. ${esc(insiders.france.methode || '')}</p>
<h3>Plus grosses cessions</h3>${insiderTable(insiders.france.ventes)}<h3>Achats et souscriptions</h3>${insiderTable(insiders.france.achats)}<h3>Déclarations tardives</h3>${insiderTable(insiders.france.tardives)}` : ''}
<h2>Documents officiels des 7 derniers jours</h2>${filingsRows ? `<table><thead><tr><th>Date</th><th>Entreprise</th><th>Document</th><th>Source</th></tr></thead><tbody>${filingsRows}</tbody></table>` : '<p>Aucun document collecté sur la période.</p>'}
<h2>Couverture médiatique sur 24 heures</h2><p class="m">Nombre d’articles indexés par GDELT comparé à la moyenne quotidienne des six jours précédents. Indicateur d’attention médiatique, pas une donnée financière.</p>
<table><thead><tr><th>Entreprise</th><th>Articles 24 h</th><th>Moyenne 6 j</th><th>Rapport</th><th>Signal</th></tr></thead><tbody>${coverageRows}</tbody></table>
<h2>Sélection de liens médias</h2><p class="m">Métadonnées GDELT. Titres et liens non vérifiés ; les articles appartiennent à leurs éditeurs.</p>${mediaBlocks || '<p>Aucun lien collecté.</p>'}
<footer><p>${esc(view.disclaimer)}</p><p>Sources : <a href="https://www.gdeltproject.org/">GDELT Project</a>, SEC EDGAR, GLEIF (CC0). Actualites.fr, édité par DeepSci Labs.</p></footer></body></html>`;
}

export function atomFeed(view, { selfUrl, siteUrl }) {
  const now = Date.parse(view.generatedAt);
  const entries = [];
  for (const company of view.companies) {
    for (const filing of company.filings) {
      if (now - filingTime(filing) > 7 * DAY) continue;
      entries.push({
        id: 'tag:actualites.fr,2026:' + filing.id,
        title: company.name + ' · ' + filing.title,
        updated: new Date(filingTime(filing)).toISOString(),
        link: filing.url,
        summary: 'Document officiel déposé auprès de la SEC le ' + fmtDate(filing.filingDate) +
          (filing.items?.length ? '. Rubriques : ' + filing.items.map(i => i + ' ' + (ITEM_LABELS[i] || '')).join(', ') : '') +
          '. Catégorie : ' + (CATEGORY_LABELS[filing.category] || CATEGORY_LABELS.autre) + '.',
      });
    }
    if (['pic', 'hausse'].includes(company.coverage.signal) && company.coverage.checkedAt) {
      const day = company.coverage.checkedAt.slice(0, 10);
      entries.push({
        id: 'tag:actualites.fr,2026:coverage:' + company.id + ':' + day,
        title: company.name + ' · ' + signalLabel(company.coverage.signal) + ' médiatique',
        updated: company.coverage.checkedAt,
        link: siteUrl + '#' + company.id,
        summary: `${company.coverage.last24h} articles indexés en 24 h, contre ${company.coverage.dailyAverage} par jour en moyenne sur la période précédente (GDELT). Indicateur d’attention médiatique, non vérifié et sans valeur de conseil financier.`,
      });
    }
  }
  const fr = view.insiders?.france || {};
  for (const t of [...(view.insiders?.achats || []), ...(view.insiders?.ventes || []), ...(fr.achats || []), ...(fr.ventes || [])]) {
    if (t.scope !== 'portefeuille') continue;
    const l = insiderLine(t);
    entries.push({
      id: 'tag:actualites.fr,2026:' + t.id,
      title: `${t.direction === 'achat' ? 'Achat' : 'Vente'} ${l.value} · ${l.issuer} · ${t.owners?.[0]?.name || ''}`,
      updated: new Date(Date.parse((t.filingDate || t.date) + 'T00:00:00Z')).toISOString(),
      link: t.url,
      summary: `${l.who} : ${l.what}, ${l.when}${l.plan}. ${t.source === 'amf' ? 'Déclaration publiée par l’AMF' : 'Formulaire 4 déposé à la SEC'}. Aucun conseil en investissement.`,
    });
  }
  entries.sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  const body = entries.slice(0, 100).map(e => `<entry><id>${esc(e.id)}</id><title>${esc(e.title)}</title><updated>${esc(e.updated)}</updated><link href="${esc(e.link)}"/><summary>${esc(e.summary)}</summary></entry>`).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><id>tag:actualites.fr,2026:intelligence:alertes</id><title>Actualites.fr Intelligence · Alertes entreprises</title>
<updated>${esc(view.generatedAt)}</updated><link rel="self" href="${esc(selfUrl)}"/><link href="${esc(siteUrl)}"/><author><name>Actualites.fr</name></author>
${body}
</feed>
`;
}

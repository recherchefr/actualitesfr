// Milliardaires : le classement Forbes 2026 (estimations, données au 1er mars 2026), les groupes cotés liés à
// leur fortune, et leurs opérations déclarées aux régulateurs. Uniquement des documents officiels : aucune vie
// privée, aucune adresse, aucun déplacement.
// Rattachement prudent d'une déclaration à une fortune :
//  - SEC : identifiant CIK du déclarant, relevé sur la page « Ownership » de la SEC (config/milliardaires.json) ;
//    seule la personne nommée par Forbes, jamais ses proches, trusts ou sociétés ;
//  - AMF (pas d'identifiant de personne) : fortune familiale seulement (« & family »), nom de famille dans le nom
//    du déclarant ET émetteur égal au groupe de la famille.
import { esc, fmtDate, ownerDisplayName } from './render.mjs';
import { layout } from './gabarit.mjs';
import { normName, slugify } from './identity.mjs';
import { effectiveDate } from './form4.mjs';
import { currencyOf, money, officialURL, operations, sourceName, totals } from './pages.mjs';

const DAY = 86_400_000;
const intFR = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
const mdFR = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const PAYS = {
  'United States': 'États-Unis', France: 'France', Spain: 'Espagne', Mexico: 'Mexique', Canada: 'Canada', India: 'Inde',
  Italy: 'Italie', China: 'Chine', Germany: 'Allemagne', Japan: 'Japon', 'Hong Kong': 'Hong Kong', Chile: 'Chili',
  Austria: 'Autriche', Switzerland: 'Suisse', Netherlands: 'Pays-Bas', Russia: 'Russie', Brazil: 'Brésil',
  Israel: 'Israël', 'Czech Republic': 'République tchèque', Indonesia: 'Indonésie', Nigeria: 'Nigeria',
  Vietnam: 'Viêt Nam', Greece: 'Grèce', 'South Korea': 'Corée du Sud', Australia: 'Australie', Sweden: 'Suède',
  Cyprus: 'Chypre', 'United Kingdom': 'Royaume-Uni', Thailand: 'Thaïlande', 'Saudi Arabia': 'Arabie saoudite',
  Norway: 'Norvège', Ireland: 'Irlande', Denmark: 'Danemark', Philippines: 'Philippines', 'South Africa': 'Afrique du Sud',
  Taiwan: 'Taïwan', 'United Arab Emirates': 'Émirats arabes unis', Colombia: 'Colombie',
};
export const SECTEURS = {
  Technology: 'Technologie', 'Fashion & Retail': 'Mode et distribution', 'Finance & Investments': 'Finance et investissement',
  Diversified: 'Diversifié', 'Food & Beverage': 'Alimentation et boissons', Telecom: 'Télécoms', 'Metals & Mining': 'Métaux et mines',
  Energy: 'Énergie', Logistics: 'Logistique', Healthcare: 'Santé', Manufacturing: 'Industrie', Automotive: 'Automobile',
  'Gambling & Casinos': 'Jeux et casinos', 'Media & Entertainment': 'Médias et divertissement', 'Real Estate': 'Immobilier',
  Sports: 'Sport', Service: 'Services', 'Construction & Engineering': 'Construction et ingénierie',
};

export const displayName = name => String(name || '').replace(/ & family$/, ' et famille').replace(/^Francoise /, 'Françoise ');

// Classement : « rang|nom|Md$|âge|pays|secteur » (l'âge n'est pas repris) ; groupes : « nom|groupes ».
export function loadForbes(text, groupsText = '') {
  const groups = new Map(String(groupsText).trim().split('\n').filter(Boolean).map(l => l.split('|')).map(([n, g]) => [n, (g || '').split(',').map(s => s.trim()).filter(Boolean)]));
  return String(text).trim().split('\n').filter(Boolean).map(line => {
    const [rank, name, worth, , country, sector] = line.split('|');
    const slug = slugify(name);
    return {
      rank: Number(rank), name, display: displayName(name), family: / & family$/.test(name),
      netWorthUsdBn: Number(worth), country, pays: PAYS[country] || country, sector, secteur: SECTEURS[sector] || sector,
      slug, url: `https://actualites.fr/milliardaires/${slug}/`, groupes: groups.get(name) || [],
    };
  });
}

export function loadLinks(config) {
  const secByCik = new Map();
  for (const [name, entries] of Object.entries(config.sec || {})) for (const e of entries) secByCik.set(e.cik, name);
  const amf = Object.entries(config.amf || {}).map(([name, r]) => ({ name, emetteur: r.emetteur, re: new RegExp(r.motifEmetteur, 'i'), noms: r.noms }));
  return { config, secByCik, amf };
}

// Nom Forbes de la fortune à laquelle une déclaration se rattache, ou null.
export function billionaireOf(row, links) {
  if (row.source === 'amf') {
    const issuer = normName(row.issuer?.name || '');
    const tokens = normName(row.owners?.[0]?.name || '').split(' ');
    const rule = links.amf.find(r => r.re.test(issuer) && r.noms.some(n => tokens.includes(n)));
    return rule ? rule.name : null;
  }
  for (const o of row.owners || []) if (links.secByCik.has(o.cik)) return links.secByCik.get(o.cik);
  return null;
}

// Regroupement par dépôt, nature et fortune : une ligne par décision déclarée.
export function declarations(rows, links) {
  const groups = new Map();
  for (const r of rows) {
    const name = billionaireOf(r, links);
    if (!name) continue;
    const key = [r.accession || r.id, r.code, r.acquiredDisposed || '', name].join('|');
    const g = groups.get(key);
    const date = effectiveDate(r) || r.date;
    if (!g) {
      // Déclarant affiché quand ce n'est pas la personne elle-même : société qui dépose avec elle (SEC), membre de la
      // famille ou société liée (AMF).
      const first = r.owners?.[0];
      const declarant = r.source === 'amf' ? 'déclarant : ' + ownerDisplayName(first)
        : first && links.secByCik.get(first.cik) !== name ? 'déclaration conjointe avec ' + first.name : null;
      groups.set(key, { name, row: r, lignes: 1, date, dateDebut: date, shares: r.shares, value: r.value, ids: [r.id], declarant });
      continue;
    }
    g.lignes++; g.ids.push(r.id);
    g.shares = typeof g.shares === 'number' && typeof r.shares === 'number' ? Math.round((g.shares + r.shares) * 1e4) / 1e4 : null;
    g.value = typeof g.value === 'number' && typeof r.value === 'number' ? Math.round((g.value + r.value) * 100) / 100 : null;
    if (date > g.date) g.date = date;
    if (date < g.dateDebut) g.dateDebut = date;
  }
  return [...groups.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.row.filingDate || '').localeCompare(a.row.filingDate || ''));
}

// Groupes suivis : portefeuille (sociétés avec fortunes liées) et groupes du fichier de configuration.
export function groupList({ portfolio, config }) {
  const list = [];
  for (const c of portfolio?.companies || []) {
    if (!c.billionaires?.length) continue;
    list.push({ nom: c.name, pays: c.country === 'FR' ? 'FR' : c.cik ? 'US' : c.country, cik: c.cik || null,
      motif: c.country === 'FR' ? (config.amf?.[c.billionaires[0]]?.motifEmetteur || null) : null, milliardaires: c.billionaires });
  }
  for (const g of config.groupes || []) list.push({ pays: g.pays || 'US', cik: g.cik || null, motif: g.motif || null, ...g });
  return list;
}

export function milliardairesData(rows, { forbes, links, portfolio, dir, nowIso }) {
  const nowMs = Date.parse(nowIso);
  const decl = declarations(rows, links);
  const byName = new Map();
  for (const d of decl) {
    const p = byName.get(d.name) || { n: 0, dernier: null };
    p.n++; if (!p.dernier || d.date > p.dernier) p.dernier = d.date;
    byName.set(d.name, p);
  }
  const companies = dir ? [...dir.companies.values()] : [];
  const groupes = groupList({ portfolio, config: links.config }).filter(g => g.cik || g.motif).map(g => {
    const company = g.cik ? dir?.companies.get('us:' + g.cik)
      : companies.find(c => c.country === 'FR' && new RegExp(g.motif, 'i').test(normName(c.declaredName || c.name)));
    const main = company ? operations(company.rows).main : [];
    const t = totals(main, { sinceMs: nowMs - 90 * DAY });
    const last = company ? [...company.rows].sort((a, b) => (effectiveDate(b) || '').localeCompare(effectiveDate(a) || ''))[0] : null;
    return { ...g, slug: company?.slug || null, t, dernier: last ? effectiveDate(last) : null, lu: !!company };
  }).sort((a, b) => (b.t.n.vente + b.t.n.achat) - (a.t.n.vente + a.t.n.achat) || (b.dernier || '').localeCompare(a.dernier || '') || a.nom.localeCompare(b.nom));
  const suivis = new Set([...links.secByCik.values(), ...links.amf.map(r => r.name)]);
  return { nowIso, declarations: decl, parNom: byName, groupes, suivis, forbes };
}

const natureOf = d => {
  const r = d.row;
  const sens = [r.acquiredDisposed === 'D' ? 'titres sortis' : r.acquiredDisposed === 'A' ? 'titres reçus' : '',
    r.ownership === 'indirecte' ? 'détention indirecte' : ''].filter(Boolean).join(', ');
  return { label: r.codeLabel || r.code || '', sens };
};

function declTable(list, { root, dir, byName }) {
  if (!list.length) return '<p class="muted">Aucune déclaration lue pour ces fortunes sur la période conservée. La collecte lit chaque heure les nouvelles déclarations : elles apparaîtront ici dès leur dépôt.</p>';
  const lines = list.map(d => {
    const r = d.row;
    const b = byName.get(d.name);
    const company = dir?.companies.get(dir.keyOf(r));
    const cur = currencyOf(r);
    const nat = natureOf(d);
    const pill = r.direction === 'vente' ? '<span class="pill p-vente">Vente</span>' : r.direction === 'achat' ? '<span class="pill p-achat">Achat</span>' : '';
    const url = officialURL(r.url);
    const when = d.dateDebut && d.dateDebut !== d.date ? `du ${fmtDate(d.dateDebut)} au ${fmtDate(d.date)}` : fmtDate(d.date);
    return `<tr>
<td data-l="Date"><strong>${esc(when)}</strong><br><span class="muted small">déposée le ${esc(fmtDate(r.filingDate))}</span></td>
<td data-l="Fortune">${b ? `<a href="${esc(b.url)}">${esc(b.display)}</a><br><span class="muted small">n° ${b.rank} Forbes, ${esc(mdFR.format(b.netWorthUsdBn))} Md$</span>` : esc(displayName(d.name))}${d.declarant ? `<br><span class="muted small">${esc(d.declarant)}</span>` : ''}</td>
<td data-l="Société">${company ? `<a href="${root}societe/${company.slug}/">${esc(company.name)}</a>` : esc(r.issuer?.name || '')}</td>
<td data-l="Nature">${pill}${esc(nat.label)}${nat.sens ? `<br><span class="muted small">${esc(nat.sens)}${d.lignes > 1 ? `, ${d.lignes} lignes` : ''}</span>` : d.lignes > 1 ? `<br><span class="muted small">${d.lignes} lignes</span>` : ''}</td>
<td data-l="Titres" class="num">${typeof d.shares === 'number' ? intFR.format(d.shares) : 'n.d.'}</td>
<td data-l="Valeur déclarée" class="num amt">${typeof d.value === 'number' ? esc(money(d.value, cur, r.currency)) : '<span class="muted">non déclarée</span>'}</td>
<td data-l="Source">${url ? `<a href="${esc(url)}" rel="nofollow noopener">${sourceName(r)}</a>` : sourceName(r)}</td>
</tr>`;
  });
  return `<div class="tbl"><table><thead><tr><th>Opération</th><th>Fortune</th><th>Société</th><th>Nature</th><th class="num">Titres</th><th class="num">Valeur déclarée</th><th>Source</th></tr></thead><tbody>${lines.join('\n')}</tbody></table></div>`;
}

const sumLine = (bucket, n, noun) => {
  if (!n) return '<span class="muted">aucune</span>';
  const parts = Object.entries(bucket).map(([cur, v]) => money(v, cur));
  return `${n} ${noun}${n > 1 ? 's' : ''}${parts.length ? '<br><span class="small">' + esc(parts.join(' et ')) + '</span>' : ''}`;
};

function groupsTable(groupes, { root, byName }) {
  const lines = groupes.map(g => {
    const names = g.milliardaires.map(n => byName.get(n)).filter(Boolean);
    return `<tr>
<td data-l="Groupe"><strong>${g.slug ? `<a href="${root}societe/${g.slug}/">${esc(g.nom)}</a>` : esc(g.nom)}</strong><br><span class="muted small">${g.pays === 'FR' ? 'Paris (AMF)' : 'Wall Street (SEC)'}</span></td>
<td data-l="Fortune liée">${names.map(b => `<a href="${esc(b.url)}">${esc(b.display)}</a>`).join(', ')}</td>
<td data-l="Cessions 90 j" class="num">${sumLine(g.t.vente, g.t.n.vente, 'cession')}</td>
<td data-l="Achats 90 j" class="num">${sumLine(g.t.achat, g.t.n.achat, 'achat')}</td>
<td data-l="Dernière opération lue">${g.dernier ? esc(fmtDate(g.dernier)) : '<span class="muted">aucune pour l’instant</span>'}</td>
</tr>`;
  });
  return `<div class="tbl"><table><thead><tr><th>Groupe</th><th>Fortune liée</th><th class="num">Cessions des dirigeants</th><th class="num">Achats des dirigeants</th><th>Dernière opération lue</th></tr></thead><tbody>${lines.join('\n')}</tbody></table></div>`;
}

function rankingTable(data, { links }) {
  const secNames = new Map();
  for (const [name, entries] of Object.entries(links.config.sec || {})) secNames.set(name, [...new Set(entries.map(e => links.config.emetteurs?.[e.emetteurCik] || e.emetteur))]);
  const lines = data.forbes.map(b => {
    const p = data.parNom.get(b.name);
    const suivi = secNames.has(b.name) ? `SEC (${esc(secNames.get(b.name).join(', '))})`
      : links.amf.find(r => r.name === b.name) ? `AMF (${esc(links.amf.find(r => r.name === b.name).emetteur)})` : '';
    return `<tr id="m-${esc(b.slug)}">
<td data-l="Rang" class="num">${b.rank}</td>
<td data-l="Nom"><a href="${esc(b.url)}">${esc(b.display)}</a></td>
<td data-l="Fortune" class="num">${esc(mdFR.format(b.netWorthUsdBn))} Md$</td>
<td data-l="Pays">${esc(b.pays)}</td>
<td data-l="Secteur">${esc(b.secteur)}</td>
<td data-l="Groupes">${esc(b.groupes.join(', '))}</td>
<td data-l="Déclarations suivies">${suivi || '<span class="muted">aucun identifiant de déclarant</span>'}${p ? `<br><span class="small">${p.n} déclaration${p.n > 1 ? 's' : ''} lue${p.n > 1 ? 's' : ''}, dernière le ${esc(fmtDate(p.dernier))}</span>` : ''}</td>
</tr>`;
  });
  const head = '<thead><tr><th class="num">Rang</th><th>Nom</th><th class="num">Fortune estimée</th><th>Pays</th><th>Secteur</th><th>Groupes</th><th>Déclarations suivies</th></tr></thead>';
  const first = lines.slice(0, 50);
  const rest = lines.slice(50);
  return `<div class="tbl"><table>${head}<tbody>${first.join('\n')}</tbody></table></div>`
    + (rest.length ? `<details class="suite-tbl"><summary>Rangs 51 à ${data.forbes.length}</summary><div class="tbl"><table>${head}<tbody>${rest.join('\n')}</tbody></table></div></details>` : '');
}

export function milliardairesPage(data, { root = '../', dir, links, limit = 40 }) {
  const byName = new Map(data.forbes.map(b => [b.name, b]));
  const nDecl = data.declarations.length;
  const actifs = data.groupes.filter(g => g.t.n.vente + g.t.n.achat > 0).length;
  const body = `
<h1>Milliardaires : leurs opérations déclarées</h1>
<p class="lead">Quand une grande fortune vend, donne ou reçoit des actions de son groupe, elle doit le déclarer. Nous relions ces déclarations officielles aux 200 premières fortunes du classement Forbes, et nous suivons ce que font les dirigeants de leurs groupes.</p>
<div class="kpis">
<div><b>${data.suivis.size} fortunes</b><span>reliées à un déclarant officiel (SEC ou AMF)</span></div>
<div><b>${intFR.format(nDecl)} déclaration${nDecl > 1 ? 's' : ''}</b><span>lues pour ces fortunes sur la période conservée</span></div>
<div><b>${actifs} groupe${actifs > 1 ? 's' : ''} sur ${data.groupes.length}</b><span>avec une cession ou un achat de dirigeant sur 90 jours</span></div>
</div>
<h2 class="h2">Leurs dernières déclarations</h2>
<p class="muted small">Toutes natures confondues : ventes et achats, mais aussi donations, conversions, exercices d’options. La valeur est celle inscrite dans la déclaration (prix par titre multiplié par le nombre de titres) ; une donation n’a pas de prix.</p>
${declTable(data.declarations.slice(0, limit), { root, dir, byName })}
<h2 class="h2">Leurs groupes : ce que vendent et achètent les dirigeants</h2>
<p class="muted small">Cessions et achats déclarés par l’ensemble des dirigeants et administrateurs de chaque groupe sur 90 jours, montants tels que déclarés. Achats automatiques et remises d’actions écartés.</p>
${groupsTable(data.groupes, { root, byName })}
<h2 class="h2">Le classement suivi</h2>
<p class="muted small">Forbes, World’s Billionaires 2026, données au 1er mars 2026 : des estimations publiées par Forbes, pas des données comptables. Chaque nom renvoie à sa fiche Actualites.fr.</p>
${rankingTable(data, { links })}
<h2 class="h2">Comment nous relions une déclaration à une fortune</h2>
<ul class="small">
<li>États-Unis : par l’identifiant officiel du déclarant à la SEC (CIK), relevé le ${esc(fmtDate(links.config.verifieLe))} sur la page de chaque société qui liste ses déclarants. Seule la personne nommée par Forbes est rattachée : les déclarations de ses proches, de ses trusts ou de ses sociétés restent visibles sur la page du groupe, sans lui être attribuées.</li>
<li>France : les déclarations publiées par l’AMF ne comportent pas d’identifiant de personne. Nous ne rattachons une déclaration qu’à une fortune familiale, quand le nom de famille figure dans le nom du déclarant et que la société est le groupe de cette famille (LVMH, L’Oréal, Kering).</li>
<li>Déclaration conjointe : quand une société d’investissement dépose avec son dirigeant (par exemple pour des titres détenus par ses fonds), la SEC enregistre les deux comme déclarants. La déclaration est alors rattachée à la fortune, avec le nom de la société et la mention « détention indirecte » : il ne s’agit pas forcément de titres détenus à titre personnel.</li>
<li>Une fortune sans identifiant de déclarant n’a pas de déclaration à suivre : société non cotée, cotation hors des États-Unis et de la France, ou absence de fonction déclarante.</li>
<li>Aucune information sur la vie privée : ni adresse, ni déplacement, ni patrimoine non déclaré.</li>
</ul>`;
  return layout({ root, title: 'Milliardaires : leurs opérations déclarées', description: 'Ventes, achats et donations d’actions déclarés par les plus grandes fortunes et par les dirigeants de leurs groupes, reliés aux documents officiels.', canonicalPath: 'milliardaires/', body, kicker: 'Actualités financières : les milliardaires' });
}

// Home : une ligne par fortune et par dépôt, la plus parlante (vente ou achat, puis donation, puis le reste) ;
// la page Milliardaires garde toutes les lignes.
const PRIORITE = ['S', 'P', 'G', 'J', 'F', 'M', 'X', 'C', 'A'];
function homeSelection(decl, limit) {
  const best = new Map();
  for (const d of decl) {
    const k = d.name + '|' + (d.row.accession || d.row.id);
    const rank = c => { const i = PRIORITE.indexOf(c); return i < 0 ? PRIORITE.length : i; };
    if (!best.has(k) || rank(d.row.code) < rank(best.get(k).row.code)) best.set(k, d);
  }
  return [...best.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.row.filingDate || '').localeCompare(a.row.filingDate || '')).slice(0, limit);
}

// Données compactes pour la home.
export function milliardairesHome(data, { dir, limit = 6 } = {}) {
  const byName = new Map(data.forbes.map(b => [b.name, b]));
  return {
    generatedAt: data.nowIso,
    suivis: data.suivis.size,
    declarations: homeSelection(data.declarations, limit).map(d => {
      const b = byName.get(d.name);
      const company = dir?.companies.get(dir.keyOf(d.row));
      return {
        nom: b?.display || displayName(d.name), rang: b?.rank || null, conjointe: d.declarant || null, fortuneMd: b?.netWorthUsdBn ?? null, slug: b?.slug || null,
        societe: company?.name || d.row.issuer?.name || null, societeSlug: company?.slug || null,
        date: d.date, depot: d.row.filingDate, nature: natureOf(d).label, sens: natureOf(d).sens, direction: d.row.direction,
        titres: d.shares, valeur: d.value, devise: currencyOf(d.row), url: officialURL(d.row.url),
      };
    }),
    groupes: data.groupes.filter(g => g.t.n.vente + g.t.n.achat > 0).slice(0, 6).map(g => ({
      nom: g.nom, slug: g.slug, cessions: g.t.n.vente, achats: g.t.n.achat, venteMontants: g.t.vente, achatMontants: g.t.achat,
    })),
  };
}

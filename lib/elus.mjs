// Page publique des élus américains : opérations déclarées par les membres de la Chambre des représentants
// (rapports de transactions périodiques, STOCK Act), lues dans les PDF du Clerk of the House.
// Information du grand public uniquement (5 U.S.C. § 13107(c)) : page gratuite, jamais reprise dans une offre
// payante ni dans un flux vendu. Aucune étiquette partisane : seuls le nom, la circonscription et les opérations
// déclarées figurent ici.
import { esc, fmtDate } from './render.mjs';
import { layout } from './gabarit.mjs';

const DAY = 86_400_000;
const intFR = new Intl.NumberFormat('fr-FR');

export const ETATS = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'Californie', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', FL: 'Floride', GA: 'Géorgie', HI: 'Hawaï', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiane', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'Nouveau-Mexique', NY: 'New York', NC: 'Caroline du Nord',
  ND: 'Dakota du Nord', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvanie', RI: 'Rhode Island',
  SC: 'Caroline du Sud', SD: 'Dakota du Sud', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginie', WA: 'Washington', WV: 'Virginie-Occidentale', WI: 'Wisconsin', WY: 'Wyoming',
  DC: 'District de Columbia', PR: 'Porto Rico', GU: 'Guam', VI: 'Îles Vierges des États-Unis',
  AS: 'Samoa américaines', MP: 'Îles Mariannes du Nord',
};

// « WV01 » -> « Virginie-Occidentale, 1re circonscription » ; « AK00 » -> « Alaska, siège unique ».
export function circonscription(code) {
  const m = /^([A-Z]{2})(\d{2})$/.exec(String(code || ''));
  if (!m) return code ? String(code) : '';
  const etat = ETATS[m[1]] || m[1];
  const n = Number(m[2]);
  return n === 0 ? `${etat}, siège unique` : `${etat}, ${n}${n === 1 ? 're' : 'e'} circonscription`;
}

// Siège : circonscription pour la Chambre ; « Sénat » pour un sénateur (l'État n'est pas donné par la liste eFD).
export const siege = member => (member?.chambre === 'Sénat' ? 'Sénat' : circonscription(member?.stateDst));

// Fourchette légale de montant : jamais un montant exact.
export function fourchette(r) {
  const f = v => intFR.format(v) + ' $';
  if (typeof r.montantMin !== 'number') return 'montant non lu';
  if (r.montantPlus || typeof r.montantMax !== 'number') return `plus de ${f(r.montantMin)}`;
  return `de ${f(r.montantMin)} à ${f(r.montantMax)}`;
}

const assetName = r => String(r.asset || '').replace(/\s*\((?:[A-Z.]{1,8})\)\s*$/, '').trim();
const clerkURL = u => (typeof u === 'string' && /^https:\/\/(disclosures-clerk\.house\.gov\/public_disc\/|efdsearch\.senate\.gov\/search\/view\/(ptr|paper)\/)/.test(u) ? u : null);
const byFiling = (a, b) => (b.filingDate || '').localeCompare(a.filingDate || '') || (b.date || '').localeCompare(a.date || '')
  || String(a.id).localeCompare(String(b.id));
const memberKey = r => `${r.member?.name || ''}|${r.member?.stateDst || ''}`;

// Synthèse : opérations récentes, élus les plus actifs, titres les plus échangés (fenêtre en jours, par date de dépôt).
export function elusData(rows = [], docs = {}, { nowIso, days = 90 } = {}) {
  const nowMs = Date.parse(nowIso);
  const sorted = [...rows].sort(byFiling);
  const recent = sorted.filter(r => nowMs - Date.parse((r.filingDate || r.date) + 'T00:00:00Z') <= days * DAY);
  const members = new Map();
  const titres = new Map();
  for (const r of recent) {
    const k = memberKey(r);
    const m = members.get(k) || { name: r.member?.name, stateDst: r.member?.stateDst, chambre: r.member?.chambre, n: 0, achats: 0, ventes: 0, dernier: null, tardives: 0 };
    m.n++; if (r.direction === 'achat') m.achats++; if (r.direction === 'vente') m.ventes++; if (r.tardive) m.tardives++;
    if (!m.dernier || r.filingDate > m.dernier) m.dernier = r.filingDate;
    members.set(k, m);
    if (r.ticker && (r.direction === 'achat' || r.direction === 'vente')) {
      const t = titres.get(r.ticker) || { ticker: r.ticker, nom: assetName(r), achats: new Set(), ventes: new Set() };
      t[r.direction === 'achat' ? 'achats' : 'ventes'].add(k);
      titres.set(r.ticker, t);
    }
  }
  const docList = Object.entries(docs);
  return {
    nowIso, days,
    total: rows.length,
    rapportsLus: docList.filter(([, d]) => d.status === 'ok').length,
    recent,
    achats: recent.filter(r => r.direction === 'achat').length,
    ventes: recent.filter(r => r.direction === 'vente').length,
    tardives: recent.filter(r => r.tardive).length,
    rapportsTardifs: new Set(recent.filter(r => r.tardive).map(r => r.docId)).size,
    membres: [...members.values()].sort((a, b) => b.n - a.n || (b.dernier || '').localeCompare(a.dernier || '')),
    titres: [...titres.values()].map(t => ({ ticker: t.ticker, nom: t.nom, acheteurs: t.achats.size, vendeurs: t.ventes.size }))
      .sort((a, b) => (b.acheteurs + b.vendeurs) - (a.acheteurs + a.vendeurs) || a.ticker.localeCompare(b.ticker)),
    illisibles: docList.filter(([, d]) => d.status === 'illisible')
      .map(([docId, d]) => ({ docId, url: d.url, filingDate: d.filingDate, member: d.member, stateDst: d.stateDst, chambre: d.chambre || null }))
      .sort((a, b) => (b.filingDate || '').localeCompare(a.filingDate || '')),
  };
}

function opsRows(list, { root, tickers }) {
  return list.map(r => {
    const url = clerkURL(r.url);
    const slug = r.ticker && tickers?.get(r.ticker);
    const pill = r.direction === 'vente' || r.direction === 'achat' ? `<span class="pill p-${r.direction}">${esc(r.typeLabel)}</span>` : esc(r.typeLabel || '');
    const asset = `${esc(assetName(r))}${r.ticker ? ` <span class="tick">${slug ? `<a href="${root}societe/${esc(slug)}/">${esc(r.ticker)}</a>` : esc(r.ticker)}</span>` : ''}`;
    const delai = typeof r.delaiJours === 'number' ? `${r.delaiJours} jour${r.delaiJours > 1 ? 's' : ''}` : 'n.d.';
    return `<tr>
<td data-l="Déclaré le"><strong>${esc(fmtDate(r.filingDate))}</strong></td>
<td data-l="Élu"><strong>${esc(r.member?.name || '')}</strong><br><span class="muted small">${esc(siege(r.member))}</span></td>
<td data-l="Titre">${asset}${r.assetLabel ? `<br><span class="muted small">${esc(r.assetLabel)}</span>` : ''}</td>
<td data-l="Opération">${pill}<br><span class="muted small">le ${esc(fmtDate(r.date))}, ${esc(r.ownerLabel === 'l’élu' ? 'par l’élu' : 'détenu par : ' + r.ownerLabel)}</span></td>
<td data-l="Montant" class="num">${esc(fourchette(r))}</td>
<td data-l="Délai" class="num">${esc(delai)}${r.tardive ? '<br><span class="flag">plus de 45 jours</span>' : ''}</td>
<td data-l="Rapport">${url ? `<a href="${esc(url)}" rel="nofollow noopener">${r.source === 'senate' ? 'Sénat' : 'PDF'}</a>` : ''}</td>
</tr>`;
  }).join('\n');
}

export function elusPage(data, { root = '../', tickers = new Map(), limit = 150 } = {}) {
  const shown = data.recent.slice(0, limit);
  const head = '<thead><tr><th>Déclaré le</th><th>Élu</th><th>Titre</th><th>Opération</th><th class="num">Montant</th><th class="num">Délai</th><th>Rapport</th></tr></thead>';
  const table = shown.length
    ? `<div class="tbl"><table>${head}<tbody>${opsRows(shown.slice(0, 40), { root, tickers })}</tbody></table></div>`
      + (shown.length > 40 ? `<details class="suite-tbl"><summary>${shown.length - 40} opérations plus anciennes</summary><div class="tbl"><table>${head}<tbody>${opsRows(shown.slice(40), { root, tickers })}</tbody></table></div></details>` : '')
      + (data.recent.length > limit ? `<p class="muted small">${limit} opérations les plus récentes sur ${intFR.format(data.recent.length)} lues sur ${data.days} jours.</p>` : '')
    : '<p class="muted">Aucun rapport lu pour l’instant : la collecte horaire lit les rapports publiés par la Chambre depuis 60 jours, 25 par passage.</p>';
  const membres = data.membres.slice(0, 15).map(m => `<li><strong>${esc(m.name)}</strong> <span class="muted small">${esc(siege(m))}</span><br><span class="small">${m.n} opération${m.n > 1 ? 's' : ''} : ${m.achats} achat${m.achats > 1 ? 's' : ''}, ${m.ventes} vente${m.ventes > 1 ? 's' : ''}${m.tardives ? `, dont ${m.tardives} déclarée${m.tardives > 1 ? 's' : ''} après 45 jours` : ''} · dernier rapport le ${esc(fmtDate(m.dernier))}</span></li>`).join('');
  const titres = data.titres.slice(0, 12).map(t => `<li><span class="tick">${esc(t.ticker)}</span> ${esc(t.nom)}<br><span class="small">${t.acheteurs} élu${t.acheteurs > 1 ? 's' : ''} acheteur${t.acheteurs > 1 ? 's' : ''}, ${t.vendeurs} vendeur${t.vendeurs > 1 ? 's' : ''}</span></li>`).join('');
  const papier = data.illisibles.slice(0, 20).map(d => `<li>${clerkURL(d.url) ? `<a href="${esc(d.url)}" rel="nofollow noopener">${esc(d.member || 'Rapport ' + d.docId)}</a>` : esc(d.member || d.docId)} <span class="muted small">${esc(d.chambre === 'Sénat' ? 'Sénat' : circonscription(d.stateDst))}, déposé le ${esc(fmtDate(d.filingDate))}</span></li>`).join('');
  const body = `
<h1>Élus américains : leurs achats et ventes déclarés</h1>
<p class="lead">Chaque membre du Congrès doit déclarer les opérations de plus de 1 000 $ sur des actions, obligations et autres titres, les siennes, celles de son conjoint et de ses enfants à charge, au plus tard 45 jours après l’opération. Nous lisons chaque rapport publié par la Chambre des représentants et par le Sénat, et le relions au document officiel.</p>
<div class="kpis">
<div><b>${intFR.format(data.achats)} achat${data.achats > 1 ? 's' : ''}, ${intFR.format(data.ventes)} vente${data.ventes > 1 ? 's' : ''}</b><span>déclarés sur ${data.days} jours</span></div>
<div><b>${intFR.format(data.rapportsTardifs)} rapport${data.rapportsTardifs > 1 ? 's' : ''} hors délai</b><span>${intFR.format(data.tardives)} opération${data.tardives > 1 ? 's' : ''} déclarée${data.tardives > 1 ? 's' : ''} plus de 45 jours après leur date</span></div>
<div><b>${intFR.format(data.rapportsLus)} rapport${data.rapportsLus > 1 ? 's' : ''} lu${data.rapportsLus > 1 ? 's' : ''}</b><span>${intFR.format(data.total)} opérations en mémoire</span></div>
</div>
<p class="note-legale small">${esc('Données publiées pour l’information du public. La loi américaine (5 U.S.C. § 13107(c)) interdit d’utiliser ces rapports à des fins commerciales, sauf par les médias pour l’information du public, ainsi que pour établir la solvabilité d’une personne ou solliciter des fonds.')}</p>
<h2 class="h2">Dernières opérations déclarées</h2>
<p class="muted small">Montants déclarés par fourchette, comme l’exige la loi : le montant exact n’est pas public. « Détenu par » indique le conjoint, une détention commune ou un enfant à charge.</p>
${table}
<div class="cols2">
<div><h2 class="h2">Les élus les plus actifs (${data.days} jours)</h2>${membres ? `<ul class="people">${membres}</ul>` : '<p class="muted">Aucune opération lue sur la période.</p>'}</div>
<div><h2 class="h2">Les titres les plus échangés par les élus</h2>${titres ? `<ul class="people">${titres}</ul><p class="muted small">Nombre d’élus distincts ayant déclaré au moins un achat ou une vente du titre, sur ${data.days} jours.</p>` : '<p class="muted">Aucun titre coté identifié sur la période.</p>'}</div>
</div>
${papier ? `<h2 class="h2">Rapports déposés sur papier</h2><p class="muted small">Ces rapports sont des images scannées : nous ne les transcrivons pas automatiquement, pour ne rien deviner. Ils sont consultables directement.</p><ul class="people">${papier}</ul>` : ''}
<h2 class="h2">Périmètre et limites</h2>
<ul class="small">
<li>Chambre des représentants : Clerk of the House, rapports de transactions périodiques (« Periodic Transaction Reports »), index annuel relu toutes les 6 heures et rapports des 60 derniers jours, 25 par passage horaire.</li>
<li>Sénat : site eFD du Secrétariat du Sénat, consulté après acceptation de ses conditions d’utilisation ; rapports électroniques des 60 derniers jours, 20 par passage horaire. Le site du Sénat ne donne pas l’État du sénateur dans sa liste : seul « Sénat » est indiqué. Le lien « Sénat » ouvre le rapport officiel, après acceptation des mêmes conditions sur le site du Sénat.</li>
<li>Délai : écart entre la date de l’opération et la date de dépôt du rapport. La loi impose un dépôt au plus tard 45 jours après l’opération : au-delà, l’opération est signalée. Un écart peut aussi venir d’une date mal saisie dans le rapport ou d’un rapport rectificatif.</li>
<li>Aucune appartenance politique n’est affichée : seuls le nom, la circonscription et les opérations déclarées.</li>
</ul>`;
  return layout({ root, title: 'Élus américains : achats et ventes d’actions déclarés', description: 'Les achats et ventes de titres déclarés par les membres du Congrès des États-Unis (Chambre des représentants et Sénat, STOCK Act), reliés à leur rapport officiel.', canonicalPath: 'elus/', body, kicker: 'Actualités financières : les élus américains' });
}

// Données compactes pour la home (lue en direct).
export function elusHome(data, { limit = 8 } = {}) {
  return {
    generatedAt: data.nowIso,
    achats: data.achats, ventes: data.ventes, tardives: data.tardives, rapportsTardifs: data.rapportsTardifs, rapportsLus: data.rapportsLus, jours: data.days,
    operations: data.recent.slice(0, limit).map(compact),
    achatsRecents: data.recent.filter(r => r.direction === 'achat').slice(0, 5).map(compact),
    ventesRecents: data.recent.filter(r => r.direction === 'vente').slice(0, 5).map(compact),
    titres: data.titres.slice(0, 6),
  };
}
function compact(r) {
  return {
    filingDate: r.filingDate, date: r.date, membre: r.member?.name, circonscription: siege(r.member), chambre: r.member?.chambre || null,
    etat: r.member?.chambre === 'Sénat' ? 'Sénat' : ETATS[String(r.member?.stateDst || '').slice(0, 2)] || null,
    detenteur: r.ownerLabel, actif: assetName(r), ticker: r.ticker, direction: r.direction, nature: r.typeLabel,
    montant: fourchette(r), min: r.montantMin, max: r.montantMax, plus: !!r.montantPlus,
    delaiJours: r.delaiJours, tardive: !!r.tardive, url: clerkURL(r.url),
  };
}

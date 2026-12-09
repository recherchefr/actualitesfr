// Journal d'analyse : une ligne par document lu qui contient au moins une opération, avec le verdict de lecture
// (cession, achat, remise écartée, achat automatique requalifié, aller-retour neutralisé…) et les alertes
// (déclaration hors délai, vente programmée, vente pour l'impôt…). Publié par la collecte dans public/journal.json
// et rejoué sur la home : il montre ce qui a réellement été lu et décidé, rien n'est simulé.
import { aggregateByFiling, AUTO_PLAN_LABELS } from './form4.mjs';
import { flagText, ownerDisplayName } from './render.mjs';

const officialURL = u => (typeof u === 'string' && /^https:\/\/(www\.sec\.gov|bdif\.amf-france\.org)\//.test(u) ? u : null);
const currency = r => (r.source !== 'amf' ? 'USD' : /^eur/i.test(r.currency || 'Euro') ? 'EUR' : r.currency || null);

function verdict(list) {
  const auto = list.find(r => r.planAuto);
  if (auto) return { type: 'ecarte', texte: `${AUTO_PLAN_LABELS[auto.planAuto] || 'Achat automatique'} : écarté des achats` };
  if (list.some(r => /Remise d.actions gratuites/.test(r.codeLabel || ''))) {
    return { type: 'ecarte', texte: 'Remise d’actions gratuites ou de performance : pas un achat' };
  }
  if (list.some(r => r.flags?.includes('aller_retour'))) return { type: 'neutre', texte: 'Aller-retour du même jour : solde nul, neutralisé' };
  const sells = aggregateByFiling(list.filter(r => r.direction === 'vente'));
  const buys = aggregateByFiling(list.filter(r => r.direction === 'achat'));
  const main = [...sells, ...buys].sort((a, b) => (b.value || 0) - (a.value || 0))[0];
  if (main) {
    const orders = main.lignes > 1 ? `, ${main.lignes} ordres regroupés` : '';
    const label = main.direction === 'vente' ? 'Cession' : /Souscription/.test(main.codeLabel || '') ? 'Souscription' : 'Achat';
    return { type: main.direction, texte: `${label}${orders}`, montant: typeof main.value === 'number' ? main.value : null, devise: currency(main) };
  }
  const other = list[0].codeLabel || list[0].code || 'Opération déclarée';
  return { type: 'autre', texte: other };
}

function alerts(list) {
  const flags = [...new Set(list.flatMap(r => r.flags || []))].filter(f => f !== 'aller_retour' && !f.startsWith('instrument:'));
  const out = flagText(flags).replace(/^ · /, '').split(' · ').filter(Boolean);
  if (list.some(r => r.plan10b5_1)) out.push('vente programmée (plan 10b5-1)');
  return out;
}

export function journalEntries(rows, { at }) {
  const byDoc = new Map();
  for (const r of rows) {
    if (!r.accession) continue;
    const key = (r.source === 'amf' ? 'amf:' : 'sec:') + r.accession;
    if (!byDoc.has(key)) byDoc.set(key, []);
    byDoc.get(key).push(r);
  }
  return [...byDoc.entries()].map(([key, list]) => {
    const r0 = list[0];
    const owner = r0.owners?.[0];
    return {
      id: key,
      at,
      source: r0.source === 'amf' ? 'AMF' : 'SEC',
      document: r0.source === 'amf' ? 'Déclaration de dirigeant' : `Formulaire ${r0.form || '4'}`,
      publie: r0.filingDate || null,
      societe: r0.issuer?.name || null,
      declarant: owner ? ownerDisplayName(owner) : null,
      fonction: owner?.roles?.[0] || null,
      ...verdict(list),
      alertes: alerts(list),
      url: officialURL(r0.url),
    };
  });
}

// Ajoute les entrées d'un passage en tête du journal ; garde 300 entrées sur 30 jours au plus.
export function appendJournal(journal = [], entries, { nowMs, max = 300, days = 30 }) {
  const seen = new Set(entries.map(e => e.id));
  return [...entries, ...journal.filter(e => !seen.has(e.id))]
    .filter(e => nowMs - Date.parse(e.at) <= days * 86_400_000)
    .slice(0, max);
}

// Indicateurs dérivés, explicitement étiquetés. Aucun indicateur médiatique n'est
// présenté comme une donnée financière ou une recommandation.

export const CATEGORY_LABELS = {
  evenement: 'Événement important',
  rapport: 'Rapport périodique',
  initie: 'Transaction d’initié déclarée',
  participation: 'Déclaration de participation',
  assemblee: 'Assemblée et vote des actionnaires',
  titres: 'Émission ou enregistrement de titres',
  autre: 'Autre document',
};

// Rubriques normalisées du formulaire 8-K (SEC).
export const ITEM_LABELS = {
  '1.01': 'Conclusion d’un accord significatif',
  '1.02': 'Résiliation d’un accord significatif',
  '1.03': 'Faillite ou mise sous administration',
  '1.05': 'Incident de cybersécurité significatif',
  '2.01': 'Acquisition ou cession d’actifs',
  '2.02': 'Résultats et situation financière',
  '2.03': 'Nouvelle obligation financière',
  '2.04': 'Événement déclenchant une obligation financière',
  '2.05': 'Coûts de sortie ou de restructuration',
  '2.06': 'Dépréciation significative',
  '3.01': 'Avis de radiation ou non-conformité de cotation',
  '3.02': 'Vente de titres non enregistrée',
  '3.03': 'Modification des droits des porteurs',
  '4.01': 'Changement de commissaire aux comptes',
  '4.02': 'États financiers antérieurs non fiables',
  '5.01': 'Changement de contrôle',
  '5.02': 'Départ ou nomination de dirigeants ou administrateurs',
  '5.03': 'Modification des statuts ou de l’exercice',
  '5.07': 'Résultats de votes des actionnaires',
  '7.01': 'Communication au titre de Regulation FD',
  '8.01': 'Autres événements',
  '9.01': 'États financiers et pièces jointes',
};

const HOUR = 3_600_000;

// Compare le volume d'articles des dernières 24 h à la moyenne quotidienne des 6 jours précédents.
export function coverageSignal(points, nowMs) {
  if (!Array.isArray(points) || points.length === 0) return { signal: 'indisponible' };
  const times = points.map(p => Date.parse(p.date));
  const earliest = Math.min(...times);
  let last24 = 0;
  let previous = 0;
  points.forEach((point, i) => {
    const age = nowMs - times[i];
    if (age < 0) return;
    if (age <= 24 * HOUR) last24 += point.value;
    else if (age <= 7 * 24 * HOUR) previous += point.value;
  });
  const coveredDays = Math.min(6, Math.max(0, (nowMs - 24 * HOUR - earliest) / (24 * HOUR)));
  if (coveredDays < 3) return { signal: 'historique_insuffisant', last24h: last24 };
  const dailyAverage = previous / coveredDays;
  const ratio = dailyAverage > 0 ? last24 / dailyAverage : null;
  let signal = 'stable';
  if (ratio !== null && ratio >= 2.5 && last24 >= 30) signal = 'pic';
  else if (ratio !== null && ratio >= 1.5 && last24 >= 15) signal = 'hausse';
  else if (ratio !== null && ratio <= 0.5 && dailyAverage >= 15) signal = 'baisse';
  return {
    signal,
    last24h: Math.round(last24),
    dailyAverage: Math.round(dailyAverage * 10) / 10,
    ratio: ratio === null ? null : Math.round(ratio * 100) / 100,
    windowDays: Math.round(coveredDays * 10) / 10,
  };
}

export function filingTitle(filing) {
  const items = (filing.items || []).filter(item => ITEM_LABELS[item]);
  const detail = items.length ? items.map(item => ITEM_LABELS[item] + ' (' + item + ')').join(' ; ')
    : CATEGORY_LABELS[filing.category] || CATEGORY_LABELS.autre;
  return filing.form + ' · ' + detail;
}

// Rapprochement d'identités sans fusion risquée : on n'accepte qu'une correspondance
// exacte après normalisation, dans le pays attendu, et unique. Sinon : non résolu.

const LEGAL_SUFFIXES = new Set([
  'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited',
  'plc', 'sa', 'se', 'ag', 'nv', 'spa', 'llc', 'lp', 'kk',
]);

export function normName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b([a-z])\.(?=[a-z]\.?(?![a-z]))/g, '$1') // « S.A. » -> « sa », « C.V. » -> « cv »
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(token => token && !LEGAL_SUFFIXES.has(token))
    .join(' ');
}

export function containsKey(key, actual) {
  const k = normName(key);
  return k.length >= 3 && (' ' + normName(actual) + ' ').includes(' ' + k + ' ');
}

// Choisit au plus un LEI parmi des candidats GLEIF.
export function resolveLEI(candidates, { legalName, country }) {
  const expected = normName(legalName);
  let exact = candidates.filter(c =>
    [c.legalName, ...(c.otherNames || [])].some(name => normName(name) === expected) &&
    (!country || c.country === country) &&
    c.entityStatus !== 'INACTIVE');
  if (exact.length > 1) {
    const issued = exact.filter(c => c.registrationStatus === 'ISSUED');
    if (issued.length === 1) exact = issued;
  }
  if (exact.length === 1) return { status: 'verified', record: exact[0] };
  return {
    status: exact.length > 1 ? 'ambiguous' : 'unresolved',
    candidates: candidates.slice(0, 5).map(c => ({ lei: c.lei, legalName: c.legalName, country: c.country })),
  };
}

// Même règle que la génération des fiches milliardaires (build.mjs).
export const slugify = s => s.replace(/ & family$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

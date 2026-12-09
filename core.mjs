// Interface historique du module (conservée pour compatibilité) ; l'implémentation est dans lib/.
import { gdeltArticles, gleifCandidates, safeURL, secFilings } from './lib/parse.mjs';

export { safeURL };

export function gdeltRows(body) {
  if (!Array.isArray(body?.articles)) throw Error('GDELT schema invalid');
  return gdeltArticles(body).map(row => ({ ...row, source: 'GDELT DOC', observed: row.seenAt }));
}

export function secRows(body, cik) {
  return secFilings(body, cik, { limit: 20 }).map(row => ({ ...row, source: 'SEC EDGAR' }));
}

export function leiRows(body) {
  return gleifCandidates(body).map(c => ({
    source: 'GLEIF',
    lei: c.lei,
    name: c.legalName,
    jurisdiction: c.jurisdiction,
    registrationStatus: c.registrationStatus,
    url: 'https://api.gleif.org/api/v1/lei-records/' + c.lei,
    status: 'registry_record',
  }));
}

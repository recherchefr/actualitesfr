// Flux « Latest Filings » de la SEC, limité aux formulaires de détention (owner=only) : Form 4 et 4/A
// déposés dans les dernières heures, au fil de l'eau. Complète l'index quotidien, publié avec plusieurs
// jours de retard (constaté le 9 déc. 2026 : dernier index disponible, celui du 4 déc.).
// Chaque dépôt figure deux fois (déclarant « Reporting » et société « Issuer ») : dédoublonnage par numéro.
import { kid, kids, parseXML, txt } from './xml.mjs';

export function currentFeedURL({ start = 0, count = 100 } = {}) {
  if (!Number.isInteger(start) || start < 0 || start > 5000) throw new Error('position invalide');
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('taille invalide');
  return `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&owner=only&start=${start}&count=${count}&output=atom`;
}

const TITLE = /^(\S+) - (.{1,200}) \((\d{1,10})\) \((Reporting|Issuer|Filer|Subject)\)$/;

export function parseCurrentFeed(xml, { forms = new Set(['4', '4/A']) } = {}) {
  const root = parseXML(xml, { maxLength: 3_000_000 });
  if (root.name !== 'feed') throw new Error('flux SEC : racine feed absente');
  const filings = new Map();
  for (const entry of kids(root, 'entry')) {
    const form = kid(entry, 'category')?.attrs.term || '';
    if (!forms.has(form)) continue;
    const accession = /accession-number=(\d{10}-\d{2}-\d{6})$/.exec(txt(kid(entry, 'id'), 120))?.[1];
    const link = kid(entry, 'link')?.attrs.href || '';
    const cik = /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/(\d{1,10})\//.exec(link)?.[1];
    const updated = txt(kid(entry, 'updated'), 40);
    if (!accession || !cik || Number.isNaN(Date.parse(updated))) continue;
    const filed = /Filed:\s*(?:<\/b>)?\s*(\d{4}-\d{2}-\d{2})/.exec(txt(kid(entry, 'summary'), 600))?.[1] || null;
    const title = TITLE.exec(txt(kid(entry, 'title'), 300));
    const current = filings.get(accession) || { accession, form, filed, updated, path: `edgar/data/${cik}/${accession}.txt`, filers: [] };
    if (Date.parse(updated) > Date.parse(current.updated)) current.updated = updated;
    if (title) current.filers.push({ name: title[2], cik: title[3].padStart(10, '0'), role: title[4] });
    filings.set(accession, current);
  }
  return [...filings.values()];
}

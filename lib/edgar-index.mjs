// Index quotidien EDGAR par type de formulaire (form.AAAAMMJJ.idx) : liste de tous les dépôts du jour.
// Un Form 4 y figure une fois par déposant (émetteur et déclarant) : dédoublonnage par numéro d'enregistrement.

const LINE_TAIL = /\s{2,}(\d{1,10})\s{2,}(\d{8}|\d{4}-\d{2}-\d{2})\s{2,}(edgar\/data\/\d{1,10}\/(\d{10}-\d{2}-\d{6})\.txt)\s*$/;

export function dailyIndexURL(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!m) throw new Error('date invalide');
  const quarter = Math.floor((Number(m[2]) - 1) / 3) + 1;
  return `https://www.sec.gov/Archives/edgar/daily-index/${m[1]}/QTR${quarter}/form.${m[1]}${m[2]}${m[3]}.idx`;
}

export const submissionURL = path => {
  if (!/^edgar\/data\/\d{1,10}\/\d{10}-\d{2}-\d{6}\.txt$/.test(path)) throw new Error('chemin EDGAR invalide');
  return 'https://www.sec.gov/Archives/' + path;
};

export function parseFormIndex(text, { forms = new Set(['4', '4/A']) } = {}) {
  if (typeof text !== 'string' || text.length > 20_000_000) throw new Error('index EDGAR invalide');
  const lines = text.split(/\r?\n/);
  // L'en-tête tient sur une ligne (index anciens) ou sur deux (« Form Type … CIK » puis « Date Filed  File Name »,
  // constaté sur les index de décembre 2026), puis une ligne de tirets.
  const header = lines.findIndex(line => /^Form Type\s+Company Name\s+CIK\b/.test(line));
  if (header === -1) throw new Error('en-tête d’index EDGAR absent');
  let rule = header + 1;
  if (!/Date Filed\s+File Name/.test(lines[header]) && /^\s*Date Filed\s+File Name\s*$/.test(lines[rule] || '')) rule++;
  if (!/^-{20,}\s*$/.test(lines[rule] || '')) throw new Error('en-tête d’index EDGAR absent');
  const seen = new Map();
  for (const line of lines.slice(rule + 1)) {
    const tail = LINE_TAIL.exec(line);
    if (!tail) continue;
    const head = line.slice(0, tail.index).split(/\s{2,}/);
    const form = head[0]?.trim();
    if (!forms.has(form)) continue;
    const accession = tail[4];
    const filed = tail[2].includes('-') ? tail[2] : `${tail[2].slice(0, 4)}-${tail[2].slice(4, 6)}-${tail[2].slice(6, 8)}`;
    const entry = seen.get(accession) || { accession, form, dateFiled: filed, path: tail[3], filers: [] };
    entry.filers.push({ cik: tail[1].padStart(10, '0'), name: head.slice(1).join(' ').trim().slice(0, 160) });
    seen.set(accession, entry);
  }
  return [...seen.values()];
}

// Jours ouvrés précédents (week-ends exclus ; les jours fériés donnent simplement un index absent).
export function previousBusinessDays(nowIso, count = 2) {
  const days = [];
  const cursor = new Date(nowIso.slice(0, 10) + 'T00:00:00Z');
  while (days.length < count) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days.push(cursor.toISOString().slice(0, 10));
  }
  return days;
}

// Page d'index du dépôt sur EDGAR, lisible par un humain (liens vers chaque document).
export function filingIndexURL(path) {
  const m = /^edgar\/data\/(\d{1,10})\/(\d{10}-\d{2}-\d{6})\.txt$/.exec(path || '');
  if (!m) throw new Error('chemin EDGAR invalide');
  return `https://www.sec.gov/Archives/edgar/data/${m[1]}/${m[2].replaceAll('-', '')}/${m[2]}-index.htm`;
}

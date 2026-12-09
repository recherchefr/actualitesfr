// Horloge des marchés et des rendez-vous du site, partagée par la collecte, les tests et le navigateur (sans
// dépendance). Calendriers vérifiés le 9 décembre 2026 :
// - Wall Street : NYSE, « Holidays & Trading Hours » (nyse.com/trade/hours-calendars) : séance 9 h 30 à 16 h (heure
//   de New York), jours fériés 2026 et 2027, clôtures anticipées à 13 h. Le Nasdaq observe les mêmes jours.
// - Euronext Paris : calendrier 2026 et 2027 des marchés au comptant (live.euronext.com, colonne Paris) ; séance
//   continue 9 h à 17 h 30 (heure de Paris). Demi-séances : clôture à 14 h 05 selon les calendriers publiés
//   (l'heure exacte n'est donnée par Euronext que sur son portail clients).
// Au-delà du 31 décembre 2027, aucun calendrier n'est connu : l'état est « hors calendrier » plutôt que deviné.

export const CALENDRIER_FIN = '2027-12-31';

export const MARCHES = {
  wallstreet: {
    nom: 'Wall Street',
    detail: 'NYSE et Nasdaq',
    tz: 'America/New_York',
    ouverture: '09:30',
    cloture: '16:00',
    fermes: ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07',
      '2026-11-26', '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18',
      '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'],
    ecourtes: { '2026-11-27': '13:00', '2026-12-24': '13:00', '2027-11-26': '13:00' },
  },
  paris: {
    nom: 'Bourse de Paris',
    detail: 'Euronext Paris',
    tz: 'Europe/Paris',
    ouverture: '09:00',
    cloture: '17:30',
    fermes: ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-12-25', '2027-01-01', '2027-03-26', '2027-03-29'],
    ecourtes: { '2026-12-24': '14:05', '2026-12-31': '14:05', '2027-12-24': '14:05', '2027-12-31': '14:05' },
  },
};

const DAY = 86_400_000;
const pad = n => String(n).padStart(2, '0');

// Date et heure locales d'un instant dans un fuseau donné.
export function localParts(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second) };
}

// Instant UTC correspondant à une date et une heure locales dans un fuseau (changements d'heure compris).
export function zonedTime(date, hhmm, tz) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const wanted = Date.UTC(y, m - 1, d, h, mi);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const p = localParts(guess, tz);
    const [py, pm, pd] = p.date.split('-').map(Number);
    const seen = Date.UTC(py, pm - 1, pd, p.hour, p.minute);
    if (seen === wanted) return guess;
    guess += wanted - seen;
  }
  return guess;
}

const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();

// État d'un marché à un instant : ouvert ou fermé, prochain événement (ouverture ou clôture) et son heure.
export function etatMarche(id, nowMs) {
  const m = MARCHES[id];
  const today = localParts(nowMs, m.tz).date;
  for (let i = 0; i < 12; i++) {
    const day = addDays(today, i);
    if (day > CALENDRIER_FIN) return { id, nom: m.nom, detail: m.detail, horsCalendrier: true };
    if ([0, 6].includes(weekday(day)) || m.fermes.includes(day)) continue;
    const open = zonedTime(day, m.ouverture, m.tz);
    const closeAt = m.ecourtes[day] || m.cloture;
    const close = zonedTime(day, closeAt, m.tz);
    const seance = m.ecourtes[day] ? 'ecourtee' : 'normale';
    if (nowMs < open) return { id, nom: m.nom, detail: m.detail, ouvert: false, prochain: 'ouverture', at: open, jour: day, seance, cloture: closeAt };
    if (nowMs < close) return { id, nom: m.nom, detail: m.detail, ouvert: true, prochain: 'cloture', at: close, jour: day, seance, cloture: closeAt };
  }
  return { id, nom: m.nom, detail: m.detail, horsCalendrier: true };
}

// Prochain passage planifié de la collecte (cron « 17 * * * », heure UTC). GitHub peut le retarder : « prévu ».
export function prochainScan(nowMs, minute = 17) {
  const d = new Date(nowMs);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), minute);
  if (t <= nowMs) t += 3_600_000;
  return t;
}

// Prochaine lettre du matin : jour ouvré suivant à 6 h (heure de Paris), ou aujourd'hui avant 6 h.
export function prochaineLettre(nowMs) {
  let day = localParts(nowMs, 'Europe/Paris').date;
  for (let i = 0; i < 8; i++) {
    if (![0, 6].includes(weekday(day))) {
      const t = zonedTime(day, '06:00', 'Europe/Paris');
      if (t > nowMs) return { at: t, jour: day };
    }
    day = addDays(day, 1);
  }
  return null;
}

// Durée lisible : « 2 j 04 h », « 3 h 07 min », « 12 min 05 s ».
export function duree(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const j = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const mi = Math.floor((s % 3600) / 60);
  const se = s % 60;
  if (j > 0) return `${j} j ${pad(h)} h`;
  if (h > 0) return `${h} h ${pad(mi)} min`;
  return `${mi} min ${pad(se)} s`;
}

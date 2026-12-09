// Horloge des marchés : dates tirées des calendriers officiels NYSE et Euronext (vérifiés le 9 déc. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { duree, etatMarche, prochaineLettre, prochainScan, zonedTime } from '../lib/marches.mjs';

const at = iso => Date.parse(iso);

test('Fuseaux : heure locale vers UTC, hiver et été', () => {
  assert.equal(new Date(zonedTime('2026-12-10', '09:30', 'America/New_York')).toISOString(), '2026-12-10T14:30:00.000Z');
  assert.equal(new Date(zonedTime('2026-07-01', '09:30', 'America/New_York')).toISOString(), '2026-07-01T13:30:00.000Z');
  assert.equal(new Date(zonedTime('2026-12-10', '09:00', 'Europe/Paris')).toISOString(), '2026-12-10T08:00:00.000Z');
  assert.equal(new Date(zonedTime('2026-07-01', '17:30', 'Europe/Paris')).toISOString(), '2026-07-01T15:30:00.000Z');
});

test('Wall Street : séance, soirée, week-end, veille de Noël écourtée, Noël fermé', () => {
  const soir = etatMarche('wallstreet', at('2026-12-09T21:30:00Z'));
  assert.equal(soir.ouvert, false);
  assert.equal(soir.prochain, 'ouverture');
  assert.equal(new Date(soir.at).toISOString(), '2026-12-10T14:30:00.000Z');
  const seance = etatMarche('wallstreet', at('2026-12-10T16:00:00Z'));
  assert.equal(seance.ouvert, true);
  assert.equal(new Date(seance.at).toISOString(), '2026-12-10T21:00:00.000Z');
  const vendredi = etatMarche('wallstreet', at('2026-12-11T22:00:00Z'));
  assert.equal(vendredi.jour, '2026-12-14', 'lundi après le week-end');
  const veille = etatMarche('wallstreet', at('2026-12-24T15:00:00Z'));
  assert.equal(veille.seance, 'ecourtee');
  assert.equal(new Date(veille.at).toISOString(), '2026-12-24T18:00:00.000Z', 'clôture à 13 h');
  const apres = etatMarche('wallstreet', at('2026-12-24T19:00:00Z'));
  assert.equal(apres.jour, '2026-12-28', 'Noël (vendredi) fermé');
});

test('Bourse de Paris : ouverture 9 h, demi-séance du 31 déc., 1er janvier fermé', () => {
  const matin = etatMarche('paris', at('2026-12-10T05:00:00Z'));
  assert.equal(new Date(matin.at).toISOString(), '2026-12-10T08:00:00.000Z');
  const reveillon = etatMarche('paris', at('2026-12-31T10:00:00Z'));
  assert.equal(reveillon.ouvert, true);
  assert.equal(new Date(reveillon.at).toISOString(), '2026-12-31T13:05:00.000Z');
  const nouvelAn = etatMarche('paris', at('2026-12-31T14:00:00Z'));
  assert.equal(nouvelAn.jour, '2027-01-04', '1er janvier fermé, puis week-end');
  assert.equal(etatMarche('paris', at('2028-01-10T10:00:00Z')).horsCalendrier, true);
});

test('Prochain scan (minute 17 UTC) et prochaine lettre (jour ouvré, 6 h à Paris)', () => {
  assert.equal(new Date(prochainScan(at('2026-12-09T20:16:00Z'))).toISOString(), '2026-12-09T20:17:00.000Z');
  assert.equal(new Date(prochainScan(at('2026-12-09T20:17:00Z'))).toISOString(), '2026-12-09T21:17:00.000Z');
  assert.equal(new Date(prochaineLettre(at('2026-12-09T20:30:00Z')).at).toISOString(), '2026-12-10T05:00:00.000Z');
  assert.equal(prochaineLettre(at('2026-12-11T06:00:00Z')).jour, '2026-12-14', 'vendredi matin passé : lundi');
  assert.equal(duree(3 * 3600_000 + 7 * 60_000), '3 h 07 min');
  assert.equal(duree(65_000), '1 min 05 s');
});

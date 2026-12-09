// Construit le site statique dans dist/ : la home, le Radar, les deux modules de rendu partagés avec la
// collecte (lib/render.mjs, lib/signals.mjs) et, si l'on fournit les données de la branche « donnees »
// (--data <dossier>), les pages sociétés, dirigeants et la lettre du matin. Aucune dépendance externe.
import { cpSync, mkdirSync, rmSync, writeFileSync, copyFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages } from '../lib/pages.mjs';
import { loadBillionaires } from '../lib/pipeline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const OUT = path.resolve(opt('--out') || path.join(ROOT, 'dist'));
const DATA = opt('--data') || process.env.DATA_DIR;

rmSync(OUT, { recursive: true, force: true });
cpSync(path.join(ROOT, 'site'), OUT, { recursive: true });
mkdirSync(path.join(OUT, 'radar/lib'), { recursive: true });
for (const file of ['render.mjs', 'signals.mjs']) copyFileSync(path.join(ROOT, 'lib', file), path.join(OUT, 'radar/lib', file));
// Horloge des marchés partagée avec la home (site/assets/salle.mjs l'importe depuis assets/).
copyFileSync(path.join(ROOT, 'lib/marches.mjs'), path.join(OUT, 'assets/marches.mjs'));
writeFileSync(path.join(OUT, '.nojekyll'), '');

if (DATA) {
  const stateFile = path.join(DATA, 'state/records.json');
  if (!existsSync(stateFile)) {
    console.log(`Pas d'état de collecte dans ${DATA} : pages générées omises.`);
  } else {
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    const lettersDir = path.join(DATA, 'public/lettres');
    const letters = existsSync(lettersDir)
      ? readdirSync(lettersDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => JSON.parse(readFileSync(path.join(lettersDir, f), 'utf8')))
      : [];
    const status = existsSync(path.join(DATA, 'public/status.json')) ? JSON.parse(readFileSync(path.join(DATA, 'public/status.json'), 'utf8')) : null;
    const nowIso = status?.lastAttempt || new Date().toISOString();
    const { files, stats } = buildPages({
      rows: Object.values(state.insiders || {}),
      letters,
      portfolio: JSON.parse(readFileSync(path.join(ROOT, 'config/portfolio.json'), 'utf8')),
      billionaires: await loadBillionaires(path.join(ROOT, 'data/forbes2026-top200.psv')),
      nowIso,
    });
    for (const [rel, content] of Object.entries(files)) {
      const file = path.join(OUT, rel);
      if (!file.startsWith(OUT + path.sep)) throw new Error('chemin refusé : ' + rel);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    console.log(`Pages générées : ${stats.societes} sociétés, ${stats.dirigeants} déclarants, ${stats.lettres} lettres (données du ${nowIso}).`);
  }
}
console.log('Site construit dans ' + path.relative(ROOT, OUT) + '/');

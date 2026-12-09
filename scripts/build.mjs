// Construit le site statique dans dist/ : la home, le Radar, les deux modules de rendu partagés avec la
// collecte (lib/render.mjs, lib/signals.mjs), les pages institutionnelles, les pages Élus et Milliardaires et, si
// l'on fournit les données de la branche « donnees » (--data <dossier>), les pages sociétés, dirigeants et la
// lettre du matin remplies. Sans données, les pages sont produites avec des états vides explicites.
import { cpSync, mkdirSync, rmSync, writeFileSync, copyFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../lib/site.mjs';
import { footer } from '../lib/gabarit.mjs';
import { loadForbes } from '../lib/milliardaires.mjs';
import { loadBillionaires } from '../lib/pipeline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const OUT = path.resolve(opt('--out') || path.join(ROOT, 'dist'));
const DATA = opt('--data') || process.env.DATA_DIR;
const json = file => JSON.parse(readFileSync(file, 'utf8'));

rmSync(OUT, { recursive: true, force: true });
cpSync(path.join(ROOT, 'site'), OUT, { recursive: true });
mkdirSync(path.join(OUT, 'radar/lib'), { recursive: true });
for (const file of ['render.mjs', 'signals.mjs']) copyFileSync(path.join(ROOT, 'lib', file), path.join(OUT, 'radar/lib', file));
// Horloge des marchés partagée avec la home (site/assets/salle.mjs l'importe depuis assets/).
copyFileSync(path.join(ROOT, 'lib/marches.mjs'), path.join(OUT, 'assets/marches.mjs'));
writeFileSync(path.join(OUT, '.nojekyll'), '');

// Pied de page commun injecté dans la home : un seul texte fait foi.
const home = path.join(OUT, 'index.html');
const html = readFileSync(home, 'utf8');
if (!/<footer[\s\S]*?<\/footer>/.test(html)) throw new Error('pied de page de la home introuvable');
writeFileSync(home, html.replace(/<footer[\s\S]*?<\/footer>/, footer('')));

let state = {};
let status = null;
let letters = [];
let nowIso = new Date().toISOString();
if (DATA) {
  const stateFile = path.join(DATA, 'state/records.json');
  if (!existsSync(stateFile)) {
    console.log(`Pas d'état de collecte dans ${DATA} : pages produites sans données.`);
  } else {
    state = json(stateFile);
    const lettersDir = path.join(DATA, 'public/lettres');
    letters = existsSync(lettersDir)
      ? readdirSync(lettersDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => json(path.join(lettersDir, f)))
      : [];
    const statusFile = path.join(DATA, 'public/status.json');
    status = existsSync(statusFile) ? json(statusFile) : null;
    nowIso = status?.lastAttempt || nowIso;
  }
}
const { files, stats } = buildSite({
  state, letters, nowIso, status,
  // Adresse du Worker du formulaire de contact (variable du dépôt CONTACT_ENDPOINT, voir .github/workflows/contact.yml).
  contactEndpoint: process.env.CONTACT_ENDPOINT || null,
  portfolio: json(path.join(ROOT, 'config/portfolio.json')),
  billionaires: await loadBillionaires(path.join(ROOT, 'data/forbes2026-top200.psv')),
  forbes: loadForbes(readFileSync(path.join(ROOT, 'data/forbes2026-top200.psv'), 'utf8'), readFileSync(path.join(ROOT, 'data/milliardaires-groupes.psv'), 'utf8')),
  linksConfig: json(path.join(ROOT, 'config/milliardaires.json')),
  sources: json(path.join(ROOT, 'config/sources.json')),
});
for (const [rel, content] of Object.entries(files)) {
  const file = path.join(OUT, rel);
  if (!file.startsWith(OUT + path.sep)) throw new Error('chemin refusé : ' + rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}
console.log(`Pages générées : ${stats.societes} sociétés, ${stats.dirigeants} déclarants, ${stats.lettres} lettres, ${stats.elus} opérations d’élus, ${stats.milliardaires} déclarations de milliardaires (données du ${nowIso}).`);
console.log('Site construit dans ' + path.relative(ROOT, OUT) + '/');

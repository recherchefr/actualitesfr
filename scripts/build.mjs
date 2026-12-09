// Construit le site statique dans dist/ : la home, le Radar et les deux modules de rendu
// partagés avec la collecte (lib/render.mjs, lib/signals.mjs), sans dépendance externe.
import { cpSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
rmSync(OUT, { recursive: true, force: true });
cpSync(path.join(ROOT, 'site'), OUT, { recursive: true });
mkdirSync(path.join(OUT, 'radar/lib'), { recursive: true });
for (const file of ['render.mjs', 'signals.mjs']) copyFileSync(path.join(ROOT, 'lib', file), path.join(OUT, 'radar/lib', file));
writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log('Site construit dans dist/');

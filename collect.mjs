// Collecte Actualites.fr Intelligence.
// Usage : node intelligence/collect.mjs [--state <dossier>]
// Par défaut, l'état et les vues publiques sont écrits dans intelligence/output/ (ignoré par git).
// SEC n'est interrogée que si SEC_USER_AGENT contient une identification avec contact réel.
import path from 'node:path';
import { ROOT_DIR, runCollection } from './lib/pipeline.mjs';

const args = process.argv.slice(2);
const stateIndex = args.indexOf('--state');
const stateDir = path.resolve(stateIndex >= 0 && args[stateIndex + 1] ? args[stateIndex + 1] : path.join(ROOT_DIR, '.state'));

const { summary, anyOk } = await runCollection({ stateDir, log: line => console.log(line) });
console.log(JSON.stringify({ ok: summary.ok, durationMs: summary.durationMs, requests: summary.requests, sources: summary.sources, added: summary.added, issues: summary.issues }, null, 1));
if (!anyOk) {
  console.error('Aucune source n’a répondu : les vues publiques précédentes sont conservées, seul status.json signale l’échec.');
  process.exitCode = 1;
}

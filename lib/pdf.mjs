// Conversion PDF vers texte par pdftotext (poppler-utils), sans dépendance npm.
// Garde-fous : signature %PDF, taille plafonnée, fichier temporaire privé, délai et sortie bornés.
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// layout : conserve la disposition en colonnes (formulaires PTR de la Chambre des représentants).
export function pdfToText(buffer, { maxBytes = 5_000_000, timeoutMs = 20_000, bin = 'pdftotext', layout = false } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return Promise.reject(new Error('document PDF invalide'));
  }
  if (buffer.length > maxBytes) return Promise.reject(new Error('document PDF trop volumineux'));
  return (async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'pdf-'));
    const file = path.join(dir, 'document.pdf');
    try {
      await writeFile(file, buffer, { mode: 0o600 });
      return await new Promise((resolve, reject) => {
        execFile(bin, [...(layout ? ['-layout'] : []), '-enc', 'UTF-8', '-q', file, '-'], { timeout: timeoutMs, maxBuffer: 2_000_000 }, (error, stdout) => {
          if (error) reject(new Error(error.code === 'ENOENT' ? 'pdftotext absent' : 'conversion PDF impossible'));
          else resolve(stdout);
        });
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  })();
}

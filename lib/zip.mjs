// Lecture d'une entrée d'archive ZIP (méthodes « stockée » et « deflate »), sans dépendance : suffisant pour l'index
// annuel des déclarations de la Chambre des représentants. Bornes : taille de l'archive, de l'entrée, nombre d'entrées.
import { inflateRawSync } from 'node:zlib';

export function zipEntries(buffer, { maxEntries = 50 } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error('archive ZIP invalide');
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 66_000); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('archive ZIP invalide');
  const count = buffer.readUInt16LE(eocd + 10);
  if (count > maxEntries) throw new Error('archive ZIP : trop d’entrées');
  let p = buffer.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('archive ZIP : répertoire illisible');
    const method = buffer.readUInt16LE(p + 10);
    const compressed = buffer.readUInt32LE(p + 20);
    const size = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const local = buffer.readUInt32LE(p + 42);
    out.push({ name: buffer.subarray(p + 46, p + 46 + nameLen).toString('utf8'), method, compressed, size, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export function zipEntry(buffer, name, { maxBytes = 20_000_000 } = {}) {
  const entry = zipEntries(buffer).find(e => e.name === name);
  if (!entry) throw new Error('archive ZIP : entrée absente ' + name);
  if (entry.size > maxBytes) throw new Error('archive ZIP : entrée trop volumineuse');
  const h = entry.local;
  if (buffer.readUInt32LE(h) !== 0x04034b50) throw new Error('archive ZIP : en-tête local illisible');
  const start = h + 30 + buffer.readUInt16LE(h + 26) + buffer.readUInt16LE(h + 28);
  const data = buffer.subarray(start, start + entry.compressed);
  const raw = entry.method === 0 ? data : entry.method === 8 ? inflateRawSync(data, { maxOutputLength: maxBytes }) : null;
  if (!raw) throw new Error('archive ZIP : méthode non prise en charge');
  if (raw.length !== entry.size) throw new Error('archive ZIP : taille inattendue');
  return raw;
}

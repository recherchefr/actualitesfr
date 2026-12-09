// Analyseur XML minimal et borné pour les documents EDGAR (Form 3, 4 et 5, puis 13D et 13G).
// Sécurité : DTD et déclarations d'entités refusées (aucune entité externe), taille, profondeur
// et nombre de nœuds plafonnés, balises fermantes contrôlées. Les préfixes d'espace de noms
// sont retirés des noms d'éléments et d'attributs (name = nom local, qname = nom complet).

export class XMLError extends Error {}

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeEntities(value) {
  return value.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/g, (match, entity) => {
    if (entity[0] === '#') {
      const code = entity[1] === 'x' || entity[1] === 'X' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      const valid = Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[entity] ?? match;
  });
}

const NAME = '[A-Za-z_][\\w.:-]*';
const OPEN_TAG = new RegExp(`<(${NAME})((?:\\s+${NAME}\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*)\\s*(/?)>`, 'y');
const CLOSE_TAG = new RegExp(`</(${NAME})\\s*>`, 'y');
const ATTRIBUTE = new RegExp(`(${NAME})\\s*=\\s*(?:"([^"<]*)"|'([^'<]*)')`, 'g');
const local = qname => qname.slice(qname.lastIndexOf(':') + 1);

export function parseXML(input, { maxLength = 5_000_000, maxDepth = 64, maxNodes = 100_000 } = {}) {
  if (typeof input !== 'string') throw new XMLError('XML attendu sous forme de texte');
  if (input.length > maxLength) throw new XMLError('XML trop volumineux');
  if (/<!DOCTYPE|<!ENTITY/i.test(input)) throw new XMLError('DTD refusée');
  const documentNode = { name: '#document', qname: '#document', attrs: {}, children: [], text: '' };
  const stack = [documentNode];
  let nodes = 0;
  let i = 0;
  const end = input.length;

  const block = (open, close, onBody) => {
    const stop = input.indexOf(close, i + open.length);
    if (stop === -1) throw new XMLError(`section ${open} non fermée`);
    onBody?.(input.slice(i + open.length, stop));
    i = stop + close.length;
  };

  while (i < end) {
    const lt = input.indexOf('<', i);
    const textStop = lt === -1 ? end : lt;
    if (textStop > i) {
      const chunk = input.slice(i, textStop);
      if (stack.length === 1 && chunk.trim()) throw new XMLError('texte hors de l’élément racine');
      stack.at(-1).text += decodeEntities(chunk);
    }
    if (lt === -1) break;
    i = lt;
    if (input.startsWith('<!--', i)) { block('<!--', '-->'); continue; }
    if (input.startsWith('<![CDATA[', i)) { block('<![CDATA[', ']]>', body => { stack.at(-1).text += body; }); continue; }
    if (input.startsWith('<?', i)) { block('<?', '?>'); continue; }
    if (input.startsWith('<!', i)) throw new XMLError('déclaration non prise en charge');
    if (input.startsWith('</', i)) {
      CLOSE_TAG.lastIndex = i;
      const match = CLOSE_TAG.exec(input);
      if (!match) throw new XMLError('balise fermante invalide');
      const current = stack.at(-1);
      if (stack.length === 1 || current.qname !== match[1]) throw new XMLError(`balise fermante inattendue : ${match[1]}`);
      stack.pop();
      i = CLOSE_TAG.lastIndex;
      continue;
    }
    OPEN_TAG.lastIndex = i;
    const match = OPEN_TAG.exec(input);
    if (!match) throw new XMLError('balise ouvrante invalide');
    if (++nodes > maxNodes) throw new XMLError('trop de nœuds');
    if (stack.length === 1 && documentNode.children.length) throw new XMLError('plusieurs éléments racines');
    const attrs = {};
    for (const [, qname, dq, sq] of match[2].matchAll(ATTRIBUTE)) {
      if (qname === 'xmlns' || qname.startsWith('xmlns:')) continue;
      attrs[local(qname)] = decodeEntities(dq ?? sq ?? '');
    }
    const node = { name: local(match[1]), qname: match[1], attrs, children: [], text: '' };
    stack.at(-1).children.push(node);
    if (!match[3]) {
      if (stack.length > maxDepth) throw new XMLError('profondeur maximale dépassée');
      stack.push(node);
    }
    i = OPEN_TAG.lastIndex;
  }
  if (stack.length !== 1) throw new XMLError(`élément non fermé : ${stack.at(-1).qname}`);
  const root = documentNode.children[0];
  if (!root) throw new XMLError('document vide');
  return root;
}

export const kids = (node, name) => (node?.children || []).filter(child => child.name === name);
export const kid = (node, name) => (node?.children || []).find(child => child.name === name) || null;

export function at(node, path) {
  let current = node;
  for (const part of path.split('/')) {
    current = kid(current, part);
    if (!current) return null;
  }
  return current;
}

export const txt = (node, max = 2000) => (node ? node.text.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function walk(node, visit) {
  if (!node) return;
  visit(node);
  for (const child of node.children) walk(child, visit);
}

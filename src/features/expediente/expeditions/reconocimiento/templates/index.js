import generalV1 from './resolucion-general.v1.json';

/**
 * Template registry. A published version is never edited: text or format changes are added as a
 * new file, so every saved resolution keeps rendering with the version it was created with.
 */
const TEMPLATES = [generalV1];

export const DEFAULT_TEMPLATE = Object.freeze({ id: 'resolucion-general', version: '1' });

const prepared = new Map(TEMPLATES.map((template) => [`${template.id}@${template.version}`, {
  ...template,
  fieldsByKey: Object.fromEntries(template.fields.map((field) => [field.key, field])),
  blocksById: new Map(template.considerandos.map((block) => [block.id, block])),
}]));

/** Returns null for an unknown id or version: there is no fallback to another template. */
export function getTemplate(id, version) {
  return prepared.get(`${id}@${version}`) || null;
}

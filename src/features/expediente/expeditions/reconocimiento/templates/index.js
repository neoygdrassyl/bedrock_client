import generalV1 from './resolucion-general.v1.json';
import desistidaV1 from './resolucion-desistida.v1.json';
import negadaV1 from './resolucion-negada.v1.json';

/**
 * Template registry. A published version is never edited: text or format changes are added as a
 * new file, so every saved resolution keeps rendering with the version it was created with.
 */
const TEMPLATES = [generalV1, desistidaV1, negadaV1];

export const DEFAULT_TEMPLATE = Object.freeze({ id: 'resolucion-general', version: '1' });

/**
 * Template used by each expedition model when nothing has been saved yet. Each model keeps its
 * draft under its own key of `reso` (`resoKey`), so a draft never loads into another model.
 */
export const MODEL_TEMPLATES = Object.freeze({
  open: DEFAULT_TEMPLATE,
  des: Object.freeze({ id: 'resolucion-desistida', version: '1' }),
  neg: Object.freeze({ id: 'resolucion-negada', version: '1' }),
});

const prepared = new Map(TEMPLATES.map((template) => [`${template.id}@${template.version}`, {
  ...template,
  // The first template was published before these keys existed.
  model: template.model || 'open',
  resoKey: template.resoKey || 'resolucion_general',
  fieldsByKey: Object.fromEntries(template.fields.map((field) => [field.key, field])),
  blocksById: new Map(template.considerandos.map((block) => [block.id, block])),
}]));

/** Returns null for an unknown id or version: there is no fallback to another template. */
export function getTemplate(id, version) {
  return prepared.get(`${id}@${version}`) || null;
}

/** Current template of a model, or null when the model has no template-driven format. */
export function defaultTemplateFor(model) {
  const entry = MODEL_TEMPLATES[model || 'open'];
  return entry ? getTemplate(entry.id, entry.version) : null;
}

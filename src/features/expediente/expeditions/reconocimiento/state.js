import { RECOGNITION_TYPE } from './eligibility';
import { AUTHENTICITY_OPTIONS, DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, signatureLines, SIGNATURE_OPTIONS } from './layout';
import { cleanAct, fingerprint, formatFieldValue, ordinal } from './format';
import { defaultTemplateFor, getTemplate } from './templates';

/** Key of the `open` model. Every template names its own key in `template.resoKey`. */
export const RESO_KEY = 'resolucion_general';
export const SCHEMA_VERSION = 1;
/** Stored in expeditions.id_public and reso.date, never inside RESO_KEY. */
export const IDENTITY_KEYS = ['nRes', 'fRes'];
const HEADER_FORM_FIELDS = ['nRes', 'fRes', 'tipoModalidad', 'fRad'];
/** Printed by article 8 when the request changes a current licence. */
const CURRENT_LICENCE_FIELDS = ['licVigente', 'fLicVigente'];

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const record = (value) => (isRecord(value) ? value : {});
const list = (value) => (Array.isArray(value) ? value : []);
const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/** expeditions JSON columns are stored double-encoded. */
export function parseStoredJson(value) {
  let parsed = value;
  for (let depth = 0; depth < 5 && typeof parsed === 'string'; depth += 1) {
    if (!parsed.trim()) return {};
    parsed = JSON.parse(parsed);
  }
  return record(parsed);
}

export const hasSavedRecognition = (reso) => isRecord(reso?.[RESO_KEY]);

/**
 * Template of a saved resolution, or the current one of the model when nothing has been saved.
 * A saved template of another model is never used.
 */
export function templateFor(saved, model = 'open') {
  if (!isRecord(saved)) return defaultTemplateFor(model);
  if (Number(saved.schemaVersion) !== SCHEMA_VERSION) return null;
  const template = getTemplate(saved.templateId, saved.templateVersion);
  return template && template.model === (model || 'open') ? template : null;
}

/**
 * Values of one resolution. It never holds template texts, ordinals or rendered text, except
 * for a default text that a person has edited.
 */
const text = (value) => String(value ?? '');
const FREE_KINDS = ['paragraph', 'item'];

/** Saved data can be incomplete or edited by hand, so every value is checked and coerced. */
export function createDraft(template, saved) {
  const data = record(saved);
  const custom = Object.fromEntries(Object.entries(record(data.custom))
    .filter(([, entry]) => isRecord(entry))
    .map(([id, entry]) => [id, { title: text(entry.title), text: text(entry.text) }]));
  const isTemplateBlock = (id) => template.blocksById.has(id);
  const removed = list(data.removed).filter(isTemplateBlock);
  const order = [...new Set(list(data.order))].filter((id) => (isTemplateBlock(id) || owns(custom, id)) && !removed.includes(id));
  // A block added to the template after a draft was saved goes next to its template
  // neighbour, not at the end.
  template.considerandos.forEach(({ id }, index) => {
    if (order.includes(id) || removed.includes(id)) return;
    const previous = template.considerandos.slice(0, index).reverse().find((block) => order.includes(block.id));
    order.splice(previous ? order.indexOf(previous.id) + 1 : 0, 0, id);
  });
  return {
    overrides: Object.fromEntries(Object.entries(record(data.overrides)).filter(([key]) => template.fieldsByKey[key]).map(([key, value]) => [key, text(value)])),
    confirmed: { ...record(data.confirmed) },
    confirmedSections: { ...record(data.confirmedSections) },
    parts: { ...record(data.parts) },
    // Free texts inside a considerando: { [blockId]: [{ id, kind, text, after }] }. `after` is
    // the template text they follow, or '' for the beginning.
    free: Object.fromEntries(Object.entries(record(data.free))
      .filter(([id]) => isTemplateBlock(id) || owns(custom, id))
      .map(([id, entries]) => [id, list(entries)
        .filter((entry) => isRecord(entry) && entry.id)
        .map((entry) => ({ id: text(entry.id), kind: FREE_KINDS.includes(entry.kind) ? entry.kind : FREE_KINDS[0], text: text(entry.text), after: text(entry.after) }))])),
    included: { ...record(data.included) },
    custom: { ...custom },
    order,
    removed,
    authenticity: AUTHENTICITY_OPTIONS.some((option) => option.value === data.authenticity) ? data.authenticity : 'Original',
    // No default: the resolution cannot be issued until the person chooses the signature lines.
    signature: SIGNATURE_OPTIONS.some((option) => option.value === data.signature) ? data.signature : '',
    pageSize: PAGE_SIZE_OPTIONS.some((option) => option.value === data.pageSize) ? data.pageSize : DEFAULT_PAGE_SIZE,
  };
}

export function serializeDraft(template, draft) {
  // The automatic act text comes from the expediente on every load, so it is never stored.
  const stored = { ...draft };
  delete stored.sourceAct;
  delete stored.facts;
  return { schemaVersion: SCHEMA_VERSION, templateId: template.id, templateVersion: template.version, ...stored };
}

/**
 * Draft that also knows the automatic «Tipo y modalidad» (from 1.1). It is kept in memory only,
 * so every rule that reads the act (wording, reso.type, technical tables) uses the same value
 * that the field shows.
 */
export const withSourceAct = (draft, sourceAct) => ({ ...draft, sourceAct: String(sourceAct ?? '') });

/**
 * Draft that also knows the values of the fields that choose texts (`fact` in the template):
 * `"value"` uses the value itself and `"filled"` only whether it has one. Kept in memory only.
 */
export function withFieldFacts(draft, template, fields) {
  const facts = Object.fromEntries(template.fields.filter((definition) => definition.fact).map((definition) => {
    const value = fields[definition.key]?.value ?? '';
    return [definition.key, definition.fact === 'filled' ? Boolean(formatFieldValue(definition, value)) : value];
  }));
  return { ...draft, facts };
}

/**
 * Act type and modality, as the document prints them. reso.type stores this same text. A typed
 * value wins, even when empty, as in `resolveFields`; otherwise the automatic one is used.
 */
export const typedAct = (draft) => cleanAct(owns(draft.overrides, 'tipoModalidad') ? draft.overrides.tipoModalidad : draft.sourceAct);

/**
 * Wording rule. The licence wording of the Word is used when «Tipo y modalidad» (typed or
 * automatic, see `typedAct`) contains the whole word "licencia" or "licencias", ignoring case
 * and accents ("licenciatura" does not count), and also while the field is empty. Any other text uses `textNoLicence`, the
 * alternative texts of the template.
 */
export function usesLicenceWording(draft) {
  const text = typedAct(draft).normalize('NFD').replace(/\p{M}/gu, '');
  return !text || /(?<![\p{L}\p{N}_])licencias?(?![\p{L}\p{N}_])/iu.test(text);
}

export const entryText = (draft, entry) => (entry.textNoLicence !== undefined && !usesLicenceWording(draft) ? entry.textNoLicence : entry.text || '');

/**
 * Changes only the keys owned by this format and keeps everything else in the resolution.
 * A draft never clears the stored date, nor changes the state or a stored act type. Those two
 * change only with `issue`, after the complete document has been validated.
 */
export function mergeResolution(latest, { template, draft, date, pot, issue = false, legacy = {} }) {
  const type = typedAct(draft);
  const merged = {
    ...latest,
    // Keys that the previous form of the same model also reads, such as reso.primero_3.
    ...legacy,
    date: date || latest.date || '',
    pot: latest.pot || pot,
    [template.resoKey || RESO_KEY]: serializeDraft(template, draft),
  };
  if (type && (issue || !latest.type)) merged.type = type;
  if (issue) merged.state = template.header.state;
  return merged;
}

export function getBlock(template, draft, id) {
  if (template.blocksById.has(id)) return template.blocksById.get(id);
  const custom = draft.custom[id];
  return custom ? { id, title: custom.title || 'Considerando libre', text: custom.text || '', custom: true, parts: [{ id: `${id}-texto`, style: 'p', literal: (custom.text || '').trim(), missing: 'Texto del considerando' }] } : null;
}

/** Puts a removed block back next to its neighbours in the template. */
export function restoreBlock(template, draft, id) {
  const ids = template.considerandos.map((block) => block.id);
  const position = ids.indexOf(id);
  const previous = ids.slice(0, position).reverse().find((entry) => draft.order.includes(entry));
  const next = ids.slice(position + 1).find((entry) => draft.order.includes(entry));
  const order = [...draft.order];
  if (previous) order.splice(order.indexOf(previous) + 1, 0, id);
  else if (next) order.splice(order.indexOf(next), 0, id);
  else order.unshift(id);
  return { ...draft, order, removed: draft.removed.filter((entry) => entry !== id) };
}

export const isBlockIncluded = (draft, block) => draft.included[block.id] ?? block.defaultOn !== false;
/** Every text of a considerando can be turned off. Texts of the articles have no id. */
export const isPartSelected = (draft, part) => !part.id || part.free || (draft.parts[part.id] ?? part.defaultOn !== false);

// A free paragraph ends a list, as a paragraph of the template does.
const FREE_STYLES = { paragraph: 'p', item: 'alpha' };
// Texts that belong to the item or paragraph before them.
const FOLLOWER_STYLES = ['alphaSub', 'alphaBody'];

/** Template texts of a block. A text that continues another one stays with it. */
function contentGroups(block) {
  const groups = [];
  block.parts.forEach((part) => {
    if ((part.append || FOLLOWER_STYLES.includes(part.style)) && groups.length) groups[groups.length - 1].push(part);
    else groups.push([part]);
  });
  return groups;
}

/** Order of a considerando: groups of template texts and the free texts between them. */
export function blockSequence(draft, block) {
  const groups = contentGroups(block);
  const anchors = groups.map(([head]) => head.id);
  const last = anchors[anchors.length - 1] || '';
  const free = draft.free[block.id] || [];
  const freeAfter = (anchor) => free
    .filter((entry) => (entry.after === '' || anchors.includes(entry.after) ? entry.after : last) === anchor)
    .map((entry) => ({ entry }));
  return [...freeAfter(''), ...groups.flatMap((group) => [{ group }, ...freeAfter(group[0].id)])];
}

export function blockParts(draft, block) {
  return blockSequence(draft, block).flatMap(({ group, entry }) => group || [{
    id: entry.id,
    free: true,
    style: FREE_STYLES[entry.kind] || FREE_STYLES.paragraph,
    literal: String(entry.text || '').trim(),
    missing: entry.kind === 'item' ? 'Texto del subítem' : 'Texto del párrafo',
  }]);
}

const withFree = (draft, blockId, entries) => ({ ...draft, free: { ...draft.free, [blockId]: entries } });

export function addFreeText(draft, block, id, kind) {
  const anchors = contentGroups(block).map(([head]) => head.id);
  return withFree(draft, block.id, [...(draft.free[block.id] || []), { id, kind, text: '', after: anchors[anchors.length - 1] || '' }]);
}

export const editFreeText = (draft, blockId, id, text) => withFree(draft, blockId, draft.free[blockId].map((entry) => (entry.id === id ? { ...entry, text } : entry)));
export const removeFreeText = (draft, blockId, id) => withFree(draft, blockId, draft.free[blockId].filter((entry) => entry.id !== id));

/**
 * Moves a free text past the next text that is printed. Texts of the template never change
 * their order, and hidden ones are skipped, so every move is visible.
 */
export function moveFreeText(draft, block, id, step) {
  const facts = documentFacts(draft);
  const shown = new Set(visibleParts(draft, block.parts, facts).map((part) => part.id));
  const sequence = blockSequence(draft, block);
  const from = sequence.findIndex(({ entry }) => entry?.id === id);
  if (from < 0) return draft;
  let to = from + step;
  while (sequence[to]?.group && !sequence[to].group.some((part) => shown.has(part.id))) to += step;
  if (to < 0 || to >= sequence.length) return draft;
  const [moved] = sequence.splice(from, 1);
  // After the removal, `to` is right after the target when moving down and before it when moving up.
  sequence.splice(to, 0, moved);
  let after = '';
  const entries = [];
  sequence.forEach(({ group, entry }) => {
    if (group) after = group[0].id;
    else entries.push({ ...entry, after });
  });
  return withFree(draft, block.id, entries);
}

/** `when` is a list of alternatives; every condition of at least one of them must match. */
function matches(when, facts) {
  return !when || when.some((conditions) => Object.entries(conditions).every(([key, expected]) => facts[key] === expected));
}

/**
 * Selected part that takes the place of `part`, if any. A part with `replaces: "<id>"` is an
 * alternative wording: while it is selected, the replaced part is neither printed nor confirmed.
 */
export const replacingPart = (draft, parts, part) => (part.id
  ? parts.find((other) => other.replaces === part.id && isPartSelected(draft, other))
  : undefined);

export function visibleParts(draft, parts, facts = {}) {
  const isActive = (part) => isPartSelected(draft, part) && !replacingPart(draft, parts, part);
  const selected = new Map(parts.filter((part) => part.id).map((part) => [part.id, isActive(part)]));
  return parts.filter((part) => isActive(part)
    && matches(part.when, facts)
    && (!part.requires || selected.get(part.requires))
    && (!part.showIfAny || part.showIfAny.some((id) => selected.get(id))));
}

// `prorroga`: the considerando of the extension is printed, so the term to resolve includes it.
// That block is off by default, so only an explicit choice turns it on.
export const documentFacts = (draft) => ({
  ...draft.facts,
  licence: usesLicenceWording(draft),
  prorroga: draft.included?.prorroga === true && Boolean(draft.order?.includes('prorroga')),
});

/** Values of the fields in `template.legacyFields`, stored under the keys the previous form reads. */
export const legacyValues = (template, fields) => Object.fromEntries(Object.entries(template.legacyFields || {})
  .map(([resoKey, key]) => [resoKey, String(fields[key]?.value ?? '')]));

/** A block with `when` only exists while its conditions match, for example the chosen reason. */
export function listBlocks(template, draft) {
  let position = 0;
  const facts = documentFacts(draft);
  return draft.order.map((id) => getBlock(template, draft, id)).filter((block) => block && matches(block.when, facts)).map((block) => {
    const included = isBlockIncluded(draft, block);
    if (included) position += 1;
    return { block, included, ordinal: included ? ordinal(position) : '' };
  });
}

export function resolveFields(template, draft, sources, identity) {
  return Object.fromEntries(template.fields.map((definition) => {
    const { key } = definition;
    if (IDENTITY_KEYS.includes(key)) return [key, { value: identity[key] || '', manual: true }];

    const source = sources[key];
    const base = source || (definition.defaultText ? { value: definition.defaultText, origin: 'Texto del modelo' } : { value: '' });
    const sourceValue = base.value || '';
    const hasSource = Boolean(sourceValue);
    if (owns(draft.overrides, key)) {
      return [key, { value: draft.overrides[key], manual: true, hasSource, origin: base.origin, note: base.note }];
    }
    return [key, {
      value: sourceValue,
      manual: false,
      hasSource,
      origin: base.origin,
      note: base.note,
      needsConfirmation: Boolean(source?.confirm) && hasSource && draft.confirmed[key] !== fingerprint(sourceValue),
    }];
  }));
}

export function isFieldFilled(template, key, fields) {
  return Boolean(formatFieldValue(template.fieldsByKey[key], fields[key].value));
}

/** Field keys printed by a text, including those used by its derived texts. */
export function textFields(template, draft, text) {
  return [...String(text ?? '').matchAll(/\{\{([\w.]+)(?:\|\w+)?\}\}/g)].flatMap(([, key]) => {
    if (template.fieldsByKey[key]) return [key];
    const derived = template.derived[key];
    return derived && !derived.block ? textFields(template, draft, entryText(draft, derived)) : [];
  });
}

function partFields(template, draft, part) {
  const cells = (part.table?.rows || []).flatMap((row) => row.cells);
  return [entryText(draft, part), ...cells].flatMap((text) => textFields(template, draft, text));
}

/**
 * Screen sections: the document data and the considerandos. The resolutive part comes from the
 * system, so it has none. Each field is shown once, in the first section that uses it, and
 * `required` only holds what the resulting document prints.
 */
export function buildSections(template, draft, fields, { types, showsTerm, showsCurrentLicence = false }) {
  const shown = new Set();
  const claim = (keys) => [...new Set(keys)].filter((key) => {
    if (shown.has(key)) return false;
    shown.add(key);
    return true;
  });
  const facts = documentFacts(draft);
  const isRecognition = types.includes(RECOGNITION_TYPE);
  const typeKey = types.join(',');
  const printed = (parts) => parts.flatMap((part) => partFields(template, draft, part));
  const asserted = (parts) => parts
    .filter((part) => part.asserts || (part.assertsNoLicence && !usesLicenceWording(draft)))
    .map((part) => entryText(draft, part).replace(/\{\{([\w.]+)(?:\|\w+)?\}\}/g, (marker, key) => fields[key]?.value ?? marker))
    .join('\n');

  // A template with fixed articles that print typed data (desisted, denied) asks for it too.
  const articleParts = template.resolutive === 'desisted' ? visibleParts(draft, template.articles.flatMap((article) => article.parts), facts) : [];
  const fixedParts = [...Object.values(template.header).map((text) => ({ text })), ...template.opening, ...articleParts];
  // Article 8 comes from the system, but its term or its current licence is typed here.
  const article8Fields = [...(showsTerm ? ['vigencia'] : []), ...(showsCurrentLicence ? CURRENT_LICENCE_FIELDS : [])];
  // Fields of the form that choose texts or signature lines. The reviewer is only needed when
  // the «Revisado» line can be printed.
  const formFields = template.formFields || [];
  const printsReviewed = !draft.signature || signatureLines(draft.signature).includes('reviewerReviewed');
  const requiredForm = formFields.filter((key) => key !== template.reviewedBy || printsReviewed);
  const sections = [{
    id: 'header',
    title: 'Datos de la resolución',
    required: [...new Set([...printed(fixedParts), ...article8Fields, ...requiredForm])],
    // The filing date is only asked for when the system does not have it.
    // A template without a filing date in its header (the denied one) does not ask for it.
    fields: claim([...HEADER_FORM_FIELDS.filter((key) => fields[key] && (key !== 'fRad' || !fields.fRad.hasSource)), ...article8Fields, ...formFields]),
    // The term of the model was written for reconocimientos.
    assertion: showsTerm && !isRecognition ? `Vigencia|${typeKey}|${fields.vigencia.value}` : '',
  }];
  listBlocks(template, draft).forEach(({ block, included, ordinal: label }) => {
    const parts = included ? visibleParts(draft, blockParts(draft, block), facts) : [];
    const onlyRecognition = isRecognition ? [] : parts.filter((part) => !part.free && (block.onlyRecognition || part.onlyRecognition));
    const required = [...new Set(printed(parts))];
    // Fields that choose the text of a selected part, such as the state of an aspect.
    const controls = included ? (block.controls || [])
      .filter((control) => !control.part || isPartSelected(draft, block.parts.find((part) => part.id === control.part) || {}))
      .map((control) => control.field) : [];
    const own = [...claim(required), ...claim(controls)];
    const reused = required.filter((key) => !own.includes(key));
    sections.push({
      id: block.id, title: block.title, block, included, ordinal: label, required, parts, fields: own, reused, onlyRecognition, isEmpty: included && !parts.length,
      assertion: [asserted(parts), onlyRecognition.length && `Solo reconocimiento|${typeKey}|${onlyRecognition.map((part) => part.id).join(',')}`].filter(Boolean).join('\n'),
    });
  });
  // A shared field can lose the section that showed it, for example when a block is removed.
  sections[0].fields.push(...claim(sections.flatMap((section) => section.required)).filter((key) => key !== 'fRad'));

  return sections.map((section) => {
    const toConfirm = section.fields.filter((key) => fields[key].needsConfirmation && (section.required.includes(key) || isFieldFilled(template, key, fields)));
    const textPending = Boolean(section.assertion) && draft.confirmedSections[section.id] !== fingerprint(section.assertion);
    return {
      ...section,
      toConfirm,
      needsConfirmation: textPending || toConfirm.length > 0,
      canConfirm: section.required.every((key) => isFieldFilled(template, key, fields)),
    };
  });
}

/** Confirms, with one action, the base text and the suggested values of a section. */
export function confirmSection(draft, section, fields) {
  return {
    ...draft,
    confirmed: { ...draft.confirmed, ...Object.fromEntries(section.toConfirm.map((key) => [key, fingerprint(fields[key].value)])) },
    confirmedSections: section.assertion
      ? { ...draft.confirmedSections, [section.id]: fingerprint(section.assertion) }
      : draft.confirmedSections,
  };
}

export function listPending(template, sections, fields) {
  const seen = new Set();
  const pending = [];
  sections.forEach((section) => {
    if (section.block?.custom && section.included && !section.block.text.trim()) {
      pending.push({ id: `rec-custom-${section.id}`, label: `Texto de «${section.title}»`, sectionId: section.id });
    }
    if (section.isEmpty) {
      pending.push({ id: `rec-content-${section.id}`, label: `«${section.title}» no tiene contenido: active o agregue un texto, o elimine el considerando`, sectionId: section.id });
    }
    (section.parts || []).filter((part) => part.free && !part.literal).forEach((part) => {
      pending.push({ id: `rec-free-${part.id}`, label: `${part.missing} en «${section.title}»`, sectionId: section.id });
    });
    section.required.forEach((key) => {
      if (seen.has(key)) return;
      seen.add(key);
      if (isFieldFilled(template, key, fields)) return;
      pending.push({
        id: `rec-field-${key}`,
        key,
        label: template.fieldsByKey[key].label,
        sectionId: sections.find((entry) => entry.fields.includes(key))?.id,
      });
    });
    if (section.needsConfirmation) {
      pending.push({ id: `rec-confirm-${section.id}`, label: `Confirmar «${section.title}»`, sectionId: section.id });
    }
  });
  return pending;
}

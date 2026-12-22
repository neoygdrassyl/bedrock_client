import { _FUN_1_PARSER, _FUN_4_PARSER } from '@/shared/config/customClasses/funCustomArrays';
import { getOpenResolutiveValues } from '../openResolutiveValues';
import { findByVersion, findRequest, readPredial, requestRowProblems, RECOGNITION_TYPE, SUBDIVISION_TYPE } from './eligibility';
import { fingerprint } from './format';
import { defaultTexts, isPlaceholder, normalizeParagraph, normalizeText, plainText, readFlags, readSavedText, withoutParagraphLabel } from './savedTexts';
import { parseStoredJson } from './state';
import { propertyAddress, propertyRegistration } from '@/shared/utils/propertyFields';

/**
 * Resolutive part. The data comes from the system and the texts from the template, which has
 * exactly those of the approved Word (CORREGIDO):
 * - A text of the template is only replaced by a customised saved text. It is only left out
 *   if its box was clearly turned off, and the person is told.
 * - Anything else that the previous form can print needs an active box and a customised text,
 *   and the person is told. Items without an editable text are never printed.
 * See savedTexts.js for what counts as customised or turned off.
 *
 * Subdivisions are the exception: the system has its own articles for them, with any other
 * type. No other type has its own articles.
 */

// Positions in duty_cb. The form saves 23 boxes, but the document only uses the first 20:
// 18 and 19 are the boxes of duties 19 and 20, and they also control the POT and RETIE
// clauses, whose own boxes are 21 and 22.
const DUTY_BOXES = 23;
const SAVED_FLAGS = { duty_cb: 20, arts_cb: 5, septimo_cb: 3, art_1_cb: 1 };
const MODEL_DUTIES = { 0: null, 2: null, 3: null, 4: null, 5: 'duty_6', 6: null, 7: null, 8: 'duty_9', 9: 'duty_10', 10: null, 11: null, 12: null, 13: null, 14: null };
const EXTRA_DUTIES = { 1: 'duty_2', 16: 'duty_17', 17: 'duty_18', 18: 'duty_19', 19: 'duty_20' };
const CLAUSES = [
  { part: 'potClause', index: 18, ownBox: 21, key: 'duty_21' },
  { part: 'retieClause', index: 19, ownBox: 22 },
];
const CONSTRUCTION_TYPE = 'D';
/** Letter of "Modificación de licencia vigente" in 1.2 (fun_1.tramite). */
const CURRENT_LICENCE_CHANGE = 'C';
const SURVEYOR_ROLE = 'INGENIERO TOPOGRAFO Y/O TOPÓGRAFO';
const CONSTRUCTION_WORDS = /\bconstru|\blicenciar\b|\blas obras\b/;
const PROPERTY_COLUMNS = ['number', 'predial', 'matricula', 'direccion', 'barrio', 'area'];
/** Keys of the saved resolution that this part reads. */
const SYSTEM_KEYS = [
  'duty_cb', 'arts_cb', 'septimo_cb', 'art_1_cb', 'art_1_cb_tb', 'art_1_txt', 'art_1_txt_tb', 'art_4_p', 'art_5', 'art_7', 'art_8', 'art_8p', 'art_8p1', 'art_9',
  'art_1p', 'duty_2', 'duty_6', 'duty_9', 'duty_10', 'duty_17', 'duty_18', 'duty_19', 'duty_20', 'duty_21',
];

const clean = (value) => String(value ?? '').trim();
const splitLots = (value) => clean(value).split('/').map(clean).filter(Boolean);
const withoutUnit = (value) => clean(value).replace(/\s*m(?:2|²)\.?$/i, '');

/** Comparable snapshot of the saved values used here. */
export const resolutiveSnapshot = (reso) => JSON.stringify(SYSTEM_KEYS.map((key) => String(reso?.[key] ?? '')));

function readStep(item, id, version) {
  return findByVersion((item.record_arc_steps || []).filter((step) => step?.id_public === id), version);
}

function readArea(item, version) {
  try {
    return clean(parseStoredJson(readStep(item, 's34', version)?.json).m2);
  } catch {
    return '';
  }
}

/** Plain text of a template part, to compare it with a saved text or to name it. */
function templateText(template, system) {
  const part = template.articles.flatMap((article) => article.parts).find((entry) => entry.system === system);
  return clean(part?.text).replace(/^\*\*ART[IÍ]CULO[^*]*\*\*\.?\s*/, '').replace(/\*\*|__|\+\+/g, '')
    .replace('{{vigencia}}', template.fieldsByKey.vigencia.defaultText);
}

const shorten = (text) => (text.length > 70 ? `${text.slice(0, 70).trimEnd()}…` : text);

/**
 * The previous form saves the "Paragrafo 1" box as art_8p1 and the "Paragrafo 2" box as art_8p,
 * but loads them the other way round, so every new save swaps the texts. Each text stays with
 * its own box selection. A text is identified by its number or because it is a known text, and
 * the other box takes the other number. If that is not clear, the order of the boxes is used.
 */
export function resolveArticle8Paragraphs(reso, defaults, renewalText) {
  const texts = [[defaults.art_8p_dv], [defaults.art_8p1_dv, renewalText]];
  const numberOf = (value) => {
    const text = normalizeText(value);
    const label = /^paragrafo\s*(?:n\S*\s*)?([12](?!\d)|primero\b|segundo\b)/.exec(text)?.[1];
    const labelled = { primero: 1, segundo: 2 }[label] || Number(label);
    if (labelled || !text) return labelled || 0;
    return texts.findIndex((known) => known.some((entry) => normalizeParagraph(entry) === normalizeParagraph(text))) + 1;
  };
  const known = [...defaultTexts('art_8p', defaults), renewalText];
  const boxes = [{ key: 'art_8p1', flag: 2 }, { key: 'art_8p', flag: 3 }]
    .map(({ key, flag }) => ({ flag, number: numberOf(reso[key]), ...readSavedText(reso[key], known, normalizeParagraph) }));
  const [first, second] = boxes.map((box) => box.number);
  const numbers = first === second ? [1, 2] : [first || 3 - second, second || 3 - first];
  return boxes.map((box, index) => ({ ...box, number: numbers[index] })).sort((a, b) => a.number - b.number);
}

/** 1.2 «Modificación de licencia vigente»: the works keep the term of the current licence. */
const isCurrentLicenceChange = (request) => clean(request?.tramite) === CURRENT_LICENCE_CHANGE;

/**
 * Article 8. With a change of a current licence its first paragraph always keeps the term of
 * that licence (art8Current), so no other saved or model text is printed in its place.
 */
function resolveArticle8({ template, reso, defaults, flags, licence, currentLicence, printExtra, notices, blocking }) {
  const body = readSavedText(reso.art_8, [...defaultTexts('art_8', defaults), templateText(template, 'art8Model')]);
  const [first, second] = resolveArticle8Paragraphs(reso, defaults, templateText(template, 'art8Renewal'));
  if (currentLicence && (body.custom || body.incomplete)) notices.push('Artículo 8: hay un texto propio guardado para el artículo, pero no se imprime porque la solicitud es una modificación de licencia vigente. Se imprime el texto que mantiene la vigencia de esa licencia.');
  else if (body.incomplete) notices.push('Artículo 8: hay un texto propio guardado con espacios sin completar (XXXX). No se imprime.');
  const parts = { art8Saved: false, art8Model: false, art8Current: false, art8Missing: false, art8First: false, art8Extension: false, art8Renewal: false };

  if (!licence && !body.custom && !currentLicence) {
    blocking.push('Artículo 8 (vigencia): «Tipo y modalidad» no menciona una licencia y el sistema no tiene un texto guardado para este artículo. Puede completarlo en EDITAR PDF.');
    if (first.custom || second.custom) notices.push('Artículo 8: hay parágrafos propios guardados que no se imprimen porque falta el texto del artículo.');
    return { parts: { ...parts, art8Missing: true }, text: '' };
  }
  if (second.incomplete) notices.push('Artículo 8, parágrafo 2: hay un texto propio guardado con espacios sin completar (XXXX). No se imprime.');
  const isRenewalOff = flags.isOff(second.flag);
  const isSecondActive = flags.isActive(second.flag);
  if (isRenewalOff && (licence || second.custom)) notices.push('CORREGIDO: no se imprime el parágrafo 2 del artículo 8 (revalidación) porque está desactivado en la resolución guardada.');
  else if (second.custom && !isSecondActive) notices.push(`Texto propio: hay un parágrafo 2 guardado para el artículo 8, pero no se imprime porque su casilla no está activa.${licence ? ' Se usa el de CORREGIDO.' : ''}`);
  const ownFirst = printExtra('parágrafo 1 del artículo 8', first, flags.isActive(first.flag));
  const ownSecond = second.custom && isSecondActive && second.text;
  // The general paragraphs are about a licence.
  const paragraphs = {
    art8First: ownFirst,
    art8Extension: licence,
    art8Renewal: !isRenewalOff && (ownSecond || licence),
  };
  if (ownFirst || ownSecond) {
    // The renewal text of the Word has no label: it continues the extension paragraph.
    const labelled = Object.keys(paragraphs).filter((key) => paragraphs[key] && !(key === 'art8Renewal' && !ownSecond));
    labelled.forEach((key, index) => {
      const text = paragraphs[key] === true ? templateText(template, key) : paragraphs[key];
      paragraphs[key] = `${labelled.length > 1 ? `Parágrafo ${index + 1}.` : 'Parágrafo.'} ${withoutParagraphLabel(text)}`;
    });
  }
  if (currentLicence) return { text: '', parts: { ...parts, ...paragraphs, art8Current: true } };
  return { text: body.text, parts: { ...parts, ...paragraphs, art8Saved: body.custom, art8Model: !body.custom } };
}

/** Rows of the table that a person saved as text, or of the system default for it. */
function readManualTable(text, area) {
  const rows = text.replace(/X{3,}\s*m2/gi, area ? `${area} m2` : '').split('\n').filter(clean).map((row) => row.split('|').map(clean));
  const header = rows[0]?.[0] === '#' ? ['Predio N°', ...rows.shift().slice(1)] : null;
  return { header, rows: rows.map((cells) => cells.map((cell) => (isPlaceholder(cell) ? '' : cell))) };
}

function manualProperty(text, area) {
  const { header, rows } = readManualTable(text, area);
  const columns = Math.max(0, header?.length || 0, ...rows.map((row) => row.length));
  const normalized = rows.map((row) => Array.from({ length: columns }, (_, index) => row[index] || ''));
  // The system writes 5 columns (no barrio) for the certificates and 6 for the form data.
  const hasArea = /[aá]rea/i.test(header?.[columns - 1] || '');
  const keys = columns === 6 && (!header || /barrio/i.test(header[4])) ? PROPERTY_COLUMNS
    : columns === 5 && hasArea ? PROPERTY_COLUMNS.filter((key) => key !== 'barrio')
      : null;
  if (!keys) return { header: header || Array.from({ length: columns }, () => ''), cells: normalized, total: '', rows: null };
  return { rows: normalized.map((cells) => Object.fromEntries(keys.map((key, index) => [key, key === 'area' ? withoutUnit(cells[index]) : cells[index]]))) };
}

function automaticProperty(item, area) {
  const property = item.fun_2 || {};
  const whole = { number: '1', predial: readPredial(item), matricula: clean(propertyRegistration(property)), direccion: clean(propertyAddress(property)), barrio: clean(property.barrio), area };
  const lots = Object.fromEntries(['predial', 'matricula', 'direccion', 'barrio'].map((key) => [key, splitLots(whole[key])]));
  const count = lots.predial.length;
  const fits = count > 1 && lots.matricula.length === count && [lots.direccion, lots.barrio].every(({ length }) => length <= 1 || length === count);
  // Data that cannot be assigned to each lot stays in one row, as in the current system.
  if (!fits) return { rows: [whole] };
  const at = (key, index) => (lots[key].length === count ? lots[key][index] : lots[key][0] || '');
  return {
    rows: Array.from({ length: count }, (_, index) => ({
      number: String(index + 1), predial: at('predial', index), matricula: at('matricula', index), direccion: at('direccion', index), barrio: at('barrio', index), area,
    })),
  };
}

/** The area of the report belongs to the whole property, so it is never repeated per lot. */
function withTotalArea(property, area) {
  if (!property.rows || property.rows.length < 2 || !area) return property;
  if (!property.rows.every((row) => row.area === area)) return property;
  return { ...property, total: area, rows: property.rows.map((row) => ({ ...row, area: '' })) };
}

const comparable = (value) => splitLots(value).map((entry) => entry.replace(/[\s-]/g, '').toUpperCase()).join('/');

/** Names both values when a considerando and article 1 print different property data. */
function propertyDifferences(template, property, considerando) {
  if (!property.rows || !considerando) return [];
  return ['predial', 'matricula', 'direccion', 'barrio'].flatMap((key) => {
    const values = property.rows.map((row) => row[key] || '').filter(Boolean);
    const printed = [...new Set(values)].length === 1 ? values[0] : values.join(' / ');
    const typed = clean(considerando[key]);
    if (!printed || !typed || comparable(printed) === comparable(typed)) return [];
    return [`${template.fieldsByKey[key].label}: el considerando dice «${typed}» y el artículo 1 imprime «${printed}» (dato del sistema).`];
  });
}

/**
 * Articles of the system for subdivisions. Its article 1 always prints "Municipio de
 * Piedecuesta" and "undefined" instead of who carries out the works. Neither can be replaced
 * safely, so both stay marked and the document cannot be downloaded.
 */
function buildSubdivision({ item, version, types, reso, officer }) {
  const property = item.fun_2 || {};
  const applicant = findByVersion(item.fun_53s, version) || {};
  const surveyor = (item.fun_52s || []).find((person) => person.role === SURVEYOR_ROLE) || {};
  const name = (person) => [person.name, person.surname].map(clean).filter(Boolean).join(' ');
  const request = findRequest(item, version) || {};
  const missing = [];
  const required = (value, label) => {
    if (clean(value)) return clean(value);
    if (!missing.includes(label)) missing.push(label);
    return { missing: label };
  };
  const saved = plainText(reso.art_1p);
  const savedParagraph = isPlaceholder(saved) ? '' : withoutParagraphLabel(saved);
  const values = {
    'sub.tipo': required(_FUN_1_PARSER(request.tipo, true), 'Tipo de licencia'),
    'sub.modalidad': required(_FUN_4_PARSER(request.m_sub, true), 'Modalidad de subdivisión (Actualizar, 1.4)'),
    'sub.direccion': required(propertyAddress(property), 'Dirección del predio'),
    'sub.barrio': clean(property.barrio) || '-',
    'sub.municipio': { missing: 'Municipio del predio' },
    'sub.matricula': required(propertyRegistration(property), 'Matrícula inmobiliaria'),
    'sub.predial': required(readPredial(item), 'Número predial'),
    'sub.titular': required(name(applicant), 'Solicitante (Actualizar, 5.3)'),
    'sub.calidad': clean(applicant.role) || '-',
    'sub.lote': clean(property.lote) || '-',
    'sub.destinatario': { missing: 'Quién efectúa las obras' },
    'sub.topografo': required(name(surveyor), 'Topógrafo (Actualizar, 5.2)'),
    'sub.topografoMatricula': required(surveyor.registration, 'Matrícula del topógrafo (Actualizar, 5.2)'),
    'sub.paragrafo': savedParagraph,
  };
  const others = types.filter((type) => type !== SUBDIVISION_TYPE);
  return {
    branch: 'subdivision',
    parts: { subSavedParagraph: Boolean(savedParagraph), subDefaultParagraph: !savedParagraph },
    values: { ...values, 'curaduria.numero': officer.nomens, 'curaduria.ciudad': officer.city },
    showsTerm: false,
    showsCurrentLicence: false,
    constructionArticles: [],
    notices: ['Subdivisión: se usan los artículos propios del sistema, con vigencia de doce (12) meses.'],
    blocking: [
      'Subdivisión, artículo 1: el texto del sistema dice siempre «Municipio de Piedecuesta» y «undefined» en lugar de quién efectúa las obras. La curaduría debe definir el texto correcto. Mientras tanto, puede completar los espacios marcados en EDITAR PDF. El formato anterior sigue disponible, pero su texto tiene los mismos errores.',
      ...(others.length ? [`Subdivisión: el numeral 1.1 también incluye ${others.join(', ')}, pero el sistema solo imprime los artículos de subdivisión. Defina cómo debe resolverse esta combinación.`] : []),
      ...(missing.length ? [`Subdivisión: faltan datos: ${missing.join('; ')}.`] : []),
    ],
  };
}

/** Numbers of the base articles whose printed text is about construction. */
function findConstructionArticles(template, licence, parts, values) {
  // Saved texts are printed through markers such as {{sistema.art8}}.
  const withValues = (text = '') => text.replace(/\{\{([\w.]+)\}\}/g, (marker, key) => (typeof values[key] === 'string' ? values[key] : ''));
  return template.articles
    .filter((article) => !article.system || parts[article.system])
    .map((article, index) => ({ article, number: index + 1 }))
    .filter(({ article }) => article.parts.some((part) => {
      const choice = part.system ? parts[part.system] : true;
      if (!choice) return false;
      return CONSTRUCTION_WORDS.test(normalizeText(typeof choice === 'string' ? choice : withValues((!licence && part.textNoLicence) || part.text)));
    }))
    .map(({ number }) => number);
}

/** Saved texts that the resolutive part prints. A change to any of them needs a new review. */
const printedSavedTexts = (parts, values) => fingerprint(JSON.stringify([
  Object.entries(parts).filter(([, choice]) => typeof choice === 'string').sort(([a], [b]) => a.localeCompare(b)),
  typeof values['sistema.art8'] === 'string' ? values['sistema.art8'] : '',
  values['sistema.publicacion'] || '',
]));

/**
 * `parts` tells the template what to do with each `system` key: false leaves the part out,
 * true prints the text of the template and a string replaces it.
 * `blocking` stops DESCARGAR PDF; `notices` are only shown.
 */
export function buildResolutive({ template, item, version, types, reso, legalRecord, people, officer, licence, considerando }) {
  const rowProblems = requestRowProblems(item, version);
  const conflict = rowProblems.conflict
    ? ['Numeral 1.1: hay varias filas para esta versión con tipos distintos y no se puede saber cuál corresponde. Corríjalo en Actualizar.'] : [];
  const rowNotice = rowProblems.emptyRow && !rowProblems.conflict ? ['Numeral 1.1: hay una fila vacía para esta versión. Se usa la fila que tiene tipos.'] : [];
  if (types.includes(SUBDIVISION_TYPE)) {
    const subdivision = buildSubdivision({ item, version, types, reso, officer });
    return { ...subdivision, blocking: [...conflict, ...subdivision.blocking], notices: [...rowNotice, ...subdivision.notices] };
  }
  // The shared values accept the area of any version. Here only the one of this version is used.
  const currentItem = { ...item, record_arc_steps: (item.record_arc_steps || []).filter((step) => step?.id_public !== 's34' || Number(step.version) === Number(version)) };
  const input = { currentItem, currentVersionR: version, recordArc: legalRecord };
  const form = getOpenResolutiveValues({ ...input, reso });
  const defaults = getOpenResolutiveValues({ ...input, reso: {} });
  const notices = [...rowNotice];
  const blocking = [...conflict];
  const flags = Object.fromEntries(Object.entries(SAVED_FLAGS).map(([key, length]) => [key, readFlags(reso[key], length)]));
  if (Object.values(flags).some((list) => list.hasIgnoredOff)) notices.push('Hay casillas guardadas incompletas en la resolución. No se usan para quitar textos de CORREGIDO.');

  const printExtra = (label, saved, isActive) => {
    if (saved.incomplete) notices.push(`Texto propio: ${label} tiene espacios sin completar (XXXX). No se imprime.`);
    if (!saved.custom) return false;
    notices.push(isActive
      ? `Texto propio: se imprime ${label}. No está en CORREGIDO.`
      : `Texto propio: hay un texto guardado para ${label}, pero no se imprime porque su casilla no está activa.`);
    return isActive && saved.text;
  };
  const extra = (label, key, list, index) => printExtra(label, readSavedText(reso[key], defaultTexts(key, defaults)), list ? list.isActive(index) : true);
  const keep = (system, isOff, key) => {
    const text = templateText(template, system);
    if (isOff) {
      notices.push(`CORREGIDO: no se imprime «${shorten(text)}» porque está desactivado en la resolución guardada.`);
      return false;
    }
    if (!key) return true;
    const saved = readSavedText(reso[key], [...defaultTexts(key, defaults), text]);
    if (saved.incomplete) notices.push(`CORREGIDO: se imprime «${shorten(text)}» porque el texto propio guardado tiene espacios sin completar (XXXX).`);
    return saved.custom ? saved.text : true;
  };

  const area = readArea(item, version);
  const manual = Number(form.art_1_cb_tb) === 1 || form.art_1_cb_tb === true || form.art_1_cb_tb === 'true';
  // The saved text is read as it is: the shared value may already have an area from another version.
  const manualText = clean(reso.art_1_txt_tb) ? String(reso.art_1_txt_tb) : defaults.art_1_txt_tb;
  const property = withTotalArea(manual ? manualProperty(manualText, area) : automaticProperty(item, area), area);
  if (manual && !(property.rows || property.cells).length) blocking.push('Predio: la tabla manual guardada del artículo 1 no tiene filas. Complétela en el formato anterior.');
  [['predial', 'número predial'], ['matricula', 'matrícula inmobiliaria'], ['direccion', 'dirección']].forEach(([key, label]) => {
    if (property.rows?.some((row) => !row[key])) blocking.push(`Predio: falta ${label}. ${manual ? 'Complete la tabla manual del artículo 1 en el formato anterior.' : 'Complételo en Actualizar, predio.'}`);
  });
  if (property.rows?.some((row) => !row.barrio) && !manual) notices.push('Predio: falta el barrio en Actualizar, predio. La celda se imprime en blanco.');
  const hasOtherArea = (item.record_arc_steps || []).some((step) => step?.id_public === 's34' && Number(step.version) !== Number(version));
  const needsArea = !manual || /X{3,}\s*m2/i.test(manualText) || (!clean(reso.art_1_txt_tb) && property.rows?.some((row) => !row.area));
  if (!area && needsArea) notices.push(`Predio: falta el área ${hasOtherArea ? 'de esta versión en Inf. Arq (la de otra versión no se usa)' : 'en Inf. Arq'}. La celda se imprime en blanco.`);
  notices.push(...propertyDifferences(template, property, considerando));

  const geo = clean(readStep(item, 'geo', version)?.value).split(';').map(clean);
  if (!geo[0] || !geo[1]) notices.push('Coordenadas: faltan en Inf. Arq. Se imprime «-», como en el sistema actual.');

  const incomplete = (rows) => rows.some((person) => !person.role || !person.name || !person.document);
  [['titulares', people.holders], ['profesionales', people.professionals]].forEach(([label, rows]) => {
    if (!rows.length) blocking.push(`No hay ${label} registrados. Regístrelos en Actualizar.`);
    else if (incomplete(rows)) blocking.push(`Hay ${label} con datos incompletos. Complételos en Actualizar.`);
  });

  // The current form always shows the texts of the reports and never the saved ones.
  [['art_4_1', 'art_4_1_dv', 'antecedentes'], ['art_4_2', 'art_4_2_dv', 'descripción']].forEach(([key, formKey, label]) => {
    if (clean(reso[key]) && normalizeText(reso[key]) !== normalizeText(form[formKey])) notices.push(`Artículo 4, ${label}: se imprime el texto actual de los informes, como en el sistema. Hay otro texto guardado en la resolución que no se usa.`);
  });
  // As in the current system, the first stored entry is used, whatever its version.
  const firstStep = (steps, id) => (steps || []).find((step) => step?.id_public === id);
  const review = item.record_eng?.record_eng_reviews?.[0];
  const otherVersion = [
    ['antecedentes o descripción (Inf. Arq)', firstStep(item.record_arc_steps, 's33')],
    ['planos (Inf. Arq)', firstStep(item.record_arc_steps, 'blue_prints')],
    ['descripción (Inf. Estr)', clean(review?.desc) ? review : null],
    ['documentos (Inf. Estr)', firstStep(item.record_eng_steps, 's430')],
    ['otro documento (Inf. Estr)', firstStep(item.record_eng_steps, 's430o')],
  ].filter(([, source]) => source && Number(source.version) !== Number(version)).map(([label]) => label);
  if (otherVersion.length) notices.push(`Artículos 4 y 5: el sistema toma datos de un informe de otra versión: ${otherVersion.join('; ')}. Verifíquelos.`);

  // This list is data. As in the current system, a list saved with only spaces prints nothing
  // and only a placeholder goes back to the default. The template already says "Se aprueban".
  const savedDocuments = plainText(form.art_5_1_dv);
  const documents = clean((isPlaceholder(savedDocuments) ? plainText(defaults.art_5_1_dv) : savedDocuments).replace(/^se aprueban\s+/i, ''));
  const systemDocuments = plainText(defaults.art_5_1_dv);
  if (documents && plainText(reso.art_5) && !isPlaceholder(savedDocuments) && normalizeText(documents) !== normalizeText(systemDocuments.replace(/^se aprueban\s+/i, ''))) {
    notices.push(`Artículo 5: se imprime la lista guardada: «${documents}». La lista actual del sistema es: «${systemDocuments || 'vacía'}».`);
  }
  if (!documents) notices.push('Artículo 5: el sistema no tiene documentos para la lista, así que se imprime vacía. Revise el texto guardado y los documentos marcados en Inf. Arq e Inf. Estr.');

  const publication = extra('el artículo de publicación', 'art_9', flags.arts_cb, 4);
  const parts = {
    art1Paragraph: extra('el parágrafo del artículo 1', 'art_1_txt', flags.art_1_cb, 0),
    antecedents: keep('antecedents', flags.arts_cb.isOff(0)),
    description: keep('description', flags.arts_cb.isOff(1)),
    areasNote: extra('la nota de las áreas del artículo 4', 'art_4_p'),
    notifyHolders: keep('notifyHolders', flags.septimo_cb.isOff(0)),
    notifyParties: keep('notifyParties', flags.septimo_cb.isOff(1)),
    notifyPlanning: extra('la tercera notificación del artículo 7', 'art_7', flags.septimo_cb, 2),
    publication: Boolean(publication),
  };
  Object.entries(MODEL_DUTIES).forEach(([index, key]) => {
    parts[`duty${index}`] = keep(`duty${index}`, flags.duty_cb.isOff(index), key);
  });
  Object.entries(EXTRA_DUTIES).forEach(([index, key]) => {
    parts[`duty${index}`] = extra(`la obligación ${Number(index) + 1} del formato anterior`, key, flags.duty_cb, index);
  });
  CLAUSES.forEach(({ part, index, ownBox, key }) => {
    const isOff = flags.duty_cb.isOff(index);
    // With 23 boxes, turning off an empty duty also turns off the clause. It only counts if
    // the box of the clause is off too.
    const contradicts = flags.duty_cb.length >= DUTY_BOXES && isOff !== flags.duty_cb.isOff(ownBox);
    parts[part] = keep(part, isOff && !contradicts, key);
    if (contradicts) notices.push(`CORREGIDO: se imprime «${shorten(templateText(template, part))}» porque sus casillas guardadas se contradicen.`);
  });
  const currentLicence = isCurrentLicenceChange(findRequest(item, version));
  const article8 = resolveArticle8({ template, reso, defaults, flags: flags.arts_cb, licence, currentLicence, printExtra, notices, blocking });
  Object.assign(parts, article8.parts);

  // The previous format fills these gaps with fixed sentences that are not in the Word.
  const reports = (key, label, isPrinted) => {
    if (!clean(form[key]) && isPrinted) notices.push(`Artículo 4, ${label}: no hay texto en los informes. Se imprime «-».`);
    return clean(form[key]) || '-';
  };
  const values = {
      'predio.rango': property.rows?.length > 1 || property.cells?.length > 1 ? `1 a ${(property.rows || property.cells).length}` : '1',
      'predio.norte': geo[0] || '-',
      'predio.este': geo[1] || '-',
      'sistema.antecedentes': reports('art_4_1_dv', 'antecedentes', parts.antecedents),
      'sistema.descripcion': reports('art_4_2_dv', 'descripción', parts.description),
      'sistema.documentos': clean(documents).replace(/[\s.,;:]+$/, ''),
      // Not printed with art8Current, which uses its own fields.
      'sistema.art8': article8.text || { missing: 'Texto del artículo 8 (vigencia)' },
      'sistema.publicacion': publication || '',
      'curaduria.numero': officer.nomens,
      'curaduria.ciudad': officer.city,
      'curaduria.web': clean(officer.web).replace(/^https?:\/\//, ''),
  };
  const needsConstructionReview = !types.some((type) => [CONSTRUCTION_TYPE, RECOGNITION_TYPE].includes(type));
  return {
    branch: 'base',
    constructionArticles: needsConstructionReview ? findConstructionArticles(template, licence, parts, values) : [],
    // Changing a printed saved text needs the review again.
    savedTextsKey: printedSavedTexts(parts, values),
    parts,
    showsTerm: parts.art8Model,
    showsCurrentLicence: parts.art8Current,
    property,
    values,
    notices,
    blocking,
  };
}

/**
 * Resolutive part of the desisted resolution. Its six articles are fixed texts of the template
 * and only print typed data, so none of the licence checks of `buildResolutive` apply.
 */
export function buildDesistedResolutive({ officer }) {
  return {
    branch: 'desisted',
    constructionArticles: [],
    savedTextsKey: '',
    parts: {},
    showsTerm: false,
    showsCurrentLicence: false,
    property: null,
    values: {
      'curaduria.numero': officer.nomens,
      'curaduria.ciudad': officer.city,
      'curaduria.web': clean(officer.web).replace(/^https?:\/\//, ''),
    },
    notices: [],
    blocking: [],
  };
}

/** Branches whose articles have no technical tables. */
const WITHOUT_TABLES = ['subdivision', 'desisted'];

/** Only known after the technical tables are calculated. */
export function technicalNotices(technical, branch) {
  if (!technical) return [];
  const notices = [];
  if (WITHOUT_TABLES.includes(branch)) {
    // Its articles have no technical tables.
  } else if (technical.otherVersion) notices.push('Tablas técnicas: el Inf. Arq es de otra versión. No se imprimen sus tablas.');
  else if (!technical.hasAreas && !technical.hasDeterminants) notices.push('Tablas técnicas: no hay datos en Inf. Arq. El artículo 4 se imprime sin tablas.');
  else if (!technical.complete) notices.push(`Tablas técnicas: faltan en Inf. Arq ${technical.hasAreas ? 'los determinantes y normas' : 'las áreas'}. Solo se imprimen las disponibles.`);
  if (!WITHOUT_TABLES.includes(branch)) notices.push(...technical.warnings);
  if (!technical.reviewer) notices.push('Firma: el sistema no devolvió quién proyectó y revisó. Esas líneas no se imprimen.');
  return notices;
}

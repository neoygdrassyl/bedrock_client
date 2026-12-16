import { GLOBAL_ID } from '@/shared/config/jsons/global-id';

/**
 * The general format is available for every licence type. This folder keeps the name of the
 * first type that used it (reconocimiento).
 */
export const RECOGNITION_MODEL = 'open';
/** Letter of "Reconocimiento de la existencia de una edificación" in 1.1. */
export const RECOGNITION_TYPE = 'F';
export const SUBDIVISION_TYPE = 'C';

// The fixed texts of the format belong to this curaduría.
const FORMAT_CURADURIA = 'cb1';

/** Trimmed, de-duplicated letters of fun_1.tipo ("D, F" -> ["D", "F"]). */
export function parseRequestTypes(tipo) {
  return [...new Set(String(tipo ?? '').split(',').map((value) => value.trim()).filter(Boolean))];
}

/** The API returns fun_1s newest first, so the row is matched by version and never by position. */
export function findByVersion(rows, version) {
  return (Array.isArray(rows) ? rows : []).find((row) => Number(row?.version) === Number(version)) || null;
}

const versionRows = (item, version) => (Array.isArray(item?.fun_1s) ? item.fun_1s : []).filter((row) => Number(row?.version) === Number(version));

/** 1.1 row of a version. Some versions also have an empty row, which is not used. */
export function findRequest(item, version) {
  const rows = versionRows(item, version);
  return rows.find((row) => parseRequestTypes(row.tipo).length) || rows[0] || null;
}

/** Letters selected in 1.1 for a version. It is empty when nothing is selected or the row is missing. */
export function requestTypes(item, version) {
  return parseRequestTypes(findRequest(item, version)?.tipo);
}

/**
 * Problems of the 1.1 rows of a version: `conflict` when they select different letters, which
 * makes it impossible to know which one counts, and `emptyRow` when an extra row is empty.
 */
export function requestRowProblems(item, version) {
  const rows = versionRows(item, version).map((row) => parseRequestTypes(row.tipo).sort().join(','));
  const filled = new Set(rows.filter(Boolean));
  return { conflict: filled.size > 1, emptyRow: rows.length > 1 && filled.size > 0 && rows.some((row) => !row) };
}

/** The PDF layout of Resolución is fixed for this curaduría, with any model or type. */
export function hasFixedLayout(currentItem, globalId = GLOBAL_ID) {
  return globalId === FORMAT_CURADURIA && Boolean(currentItem);
}

/** Models with a template-driven panel: the general format and the desisted and denied resolutions. */
export const DESISTED_MODEL = 'des';
export const DENIED_MODEL = 'neg';
export const PANEL_MODELS = Object.freeze([RECOGNITION_MODEL, DESISTED_MODEL, DENIED_MODEL]);

export function usesGeneralFormat(currentItem, model, globalId = GLOBAL_ID) {
  return PANEL_MODELS.includes(model || RECOGNITION_MODEL) && hasFixedLayout(currentItem, globalId);
}

/** Predial number of the property. The second field is only used when the first one is empty. */
export function readPredial(item) {
  const [first, second] = [item?.fun_2?.catastral, item?.fun_2?.catastral_2].map((value) => String(value ?? '').trim());
  return first || second;
}

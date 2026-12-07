import { richTextToPlainText } from '@/shared/utils/richTextBlockNote';

/**
 * Decides whether a saved text is really customised and whether a saved box is really off.
 * The previous form saves its default texts and its active boxes every time, so neither of
 * them proves that a person chose anything.
 */

// Values that the code has used to build its default texts.
const CITIES = ['Bucaramanga', 'Piedecuesta', 'Floridablanca', 'Lebrija'];
const POT_AGREEMENTS = ['11/2014', '11/2003'];
const GENERIC_POT_TEXT = 'Plan de Ordenamiento Territorial. Articulos...';

const clean = (value) => String(value ?? '').trim();

export const isPlaceholder = (value) => /X{3,}/i.test(value) || /\(X{2,}\)/i.test(value);
/** Some texts can be saved as rich text. */
export const plainText = (value) => clean(richTextToPlainText(value));

/** Two texts with the same result only differ in their formatting. */
export function normalizeText(value) {
  const withoutTags = plainText(value).replace(/<\/?[a-z][^>]*>/gi, ' ');
  // Decodes entities. A parsed document never runs scripts or loads resources.
  const decoded = new DOMParser().parseFromString(withoutTags.replace(/</g, '&lt;'), 'text/html').body.textContent;
  return decoded
    .normalize('NFKD')
    .replace(/[\p{M}​-‍⁠﻿]/gu, '')
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** Removes only a leading label, such as "Parágrafo 2." or "PARÁGRAFO SEGUNDO:". */
export function withoutParagraphLabel(value) {
  const text = String(value);
  const label = /^\s*par(?:á|a\u0301?)grafo(?:\s+(?:n[°º.]*\s*)?(?:[1-9](?!\d)[°º]?|primero|segundo|tercero|[uú]nico))?(?![\p{L}\p{N}])/iu.exec(text)?.[0];
  if (!label) return text;
  const rest = text.slice(label.length);
  const content = /^\s*[.:)\-–—]+\s*/.test(rest) ? rest.replace(/^\s*[.:)\-–—]+\s*/, '') : (/^\s+(?=\p{Lu})/u.test(rest) && rest.trimStart());
  return content || text;
}

const normalizedLabel = /^paragrafo\s*(?:n\S*\s+)?(?:\d+|primero|segundo|tercero|unico)?(?![\p{L}\p{N}])[^\p{L}\p{N}]*/u;
export const normalizeParagraph = (value) => normalizeText(value).replace(normalizedLabel, '');

/** Every default that the code could have saved for a key. */
export function defaultTexts(key, defaults) {
  const current = defaults[`${key}_dv`] ?? defaults[key] ?? '';
  if (key === 'art_1_txt') return CITIES.map((city) => current.replace(/(Área Metropolitana de )[^(]+(?= \()/, `$1${city}`));
  if (key === 'duty_21') {
    const text = current.replace(/^Acuerdo \S+\. /, '');
    return POT_AGREEMENTS.flatMap((pot) => [text, GENERIC_POT_TEXT].map((body) => `Acuerdo ${pot}. ${body}`));
  }
  // The two paragraphs swap their keys on each save.
  if (key === 'art_8p' || key === 'art_8p1') return [defaults.art_8p_dv, defaults.art_8p1_dv];
  return [current];
}

/**
 * `custom` is only true for a complete text that matches none of the known ones. `incomplete`
 * is a customised text that still has placeholders, so it cannot be printed.
 */
export function readSavedText(value, knownTexts, normalize = normalizeText) {
  const text = plainText(value);
  const normalized = normalize(text);
  if (!normalized || knownTexts.some((known) => normalize(known) === normalized)) return { text: '', custom: false, incomplete: false };
  const incomplete = isPlaceholder(text);
  return { text: incomplete ? '' : text, custom: !incomplete, incomplete };
}

/** Saved boxes ("1,0" or "true,false"). Without a list, the previous form shows them all active. */
export function readFlags(saved, expectedLength) {
  const entries = saved ? String(saved).split(/[,;]/).map((entry) => entry.trim().toLowerCase()) : [];
  const at = (index) => ({ 1: true, true: true, 0: false, false: false })[entries[index]];
  return {
    length: entries.length,
    /** For texts that are not in the model: the box must be active. */
    isActive: (index) => !entries.length || at(index) === true,
    /** For items of the model: only an explicit "off" in a complete list counts. */
    isOff: (index) => entries.length >= expectedLength && at(index) === false,
    /** A short list cannot be matched safely with its boxes. */
    hasIgnoredOff: entries.length > 0 && entries.length < expectedLength && entries.some((_, index) => at(index) === false),
  };
}

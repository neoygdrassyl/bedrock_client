const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const UNITS = ['', 'PRIMERO', 'SEGUNDO', 'TERCERO', 'CUARTO', 'QUINTO', 'SEXTO', 'SÉPTIMO', 'OCTAVO', 'NOVENO'];
const TENS = ['', 'DÉCIMO', 'VIGÉSIMO', 'TRIGÉSIMO', 'CUADRAGÉSIMO', 'QUINCUAGÉSIMO', 'SEXAGÉSIMO', 'SEPTUAGÉSIMO', 'OCTOGÉSIMO', 'NONAGÉSIMO'];

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 1 -> PRIMERO, 11 -> DÉCIMO PRIMERO, 21 -> VIGÉSIMO PRIMERO (same spelling style as the Word). */
export function ordinal(position) {
  if (!Number.isInteger(position) || position < 1 || position > 99) return `N.º ${position}`;
  return [TENS[Math.floor(position / 10)], UNITS[position % 10]].filter(Boolean).join(' ');
}

/** 0 -> a, 25 -> z, 26 -> aa */
export function letter(index) {
  const last = String.fromCharCode(97 + (index % 26));
  return index < 26 ? last : letter(Math.floor(index / 26) - 1) + last;
}

export function toIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? '').trim());
  if (!match) return '';
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const valid = date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return valid ? `${year}-${month}-${day}` : '';
}

export function formatLongDate(value) {
  const iso = toIsoDate(value);
  if (!iso) return '';
  const [year, month, day] = iso.split('-');
  return `${day} de ${MONTHS[Number(month) - 1]} de ${year}`;
}

export function formatShortDate(value) {
  const iso = toIsoDate(value);
  return iso ? iso.split('-').reverse().join('/') : '';
}

/** Accepts "1, 2, 3", "1, 2 y 3" and "1, 2, y 3". Only a separate "y" is a separator. */
export function splitList(value) {
  return String(value ?? '').split(/,(?:\s*y(?=\s))?|\s+y(?=\s)/i).map((entry) => entry.trim()).filter(Boolean);
}

export function formatList(value) {
  const entries = splitList(value);
  if (entries.length < 2) return entries[0] || '';
  return `${entries.slice(0, -1).join(', ')} y ${entries[entries.length - 1]}`;
}

/** Returns '' for zero or for text that is not a clear amount, so it is reported as missing. */
export function formatMoney(value) {
  const raw = String(value ?? '').replace(/[$\s]/g, '');
  let normalized = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(raw)) normalized = raw.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) normalized = raw.replace(/,/g, '');
  else if (/^\d+([.,]\d{1,2})?$/.test(raw)) normalized = raw.replace(',', '.');
  if (!(Number(normalized) > 0)) return '';
  const [whole, decimals = ''] = normalized.split('.');
  const grouped = whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `$ ${grouped}${Number(decimals) ? `,${decimals.padEnd(2, '0')}` : ''}`;
}

/** Text in one line. Other modules show it in a one-line input, which joins broken lines. */
export const toSingleLine = (value) => String(value ?? '').replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ').trim();

/** Printed as typed, without final punctuation that would clash with the template. */
export const cleanAct = (value) => toSingleLine(value).replace(/[\s.,;:]+$/, '');

const TERM_UNITS = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidos', 'veintitres', 'veinticuatro', 'veinticinco', 'veintiseis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TERM_TENS = { 3: 'treinta', 4: 'cuarenta', 5: 'cincuenta', 6: 'sesenta', 7: 'setenta', 8: 'ochenta', 9: 'noventa' };
const MAX_TERM = 120;

/** Spanish words of 1 to 120, without accents ("veinticuatro", "ciento veinte"). */
function termWords(number) {
  if (number === 100) return 'cien';
  if (number > 100) return `ciento ${termWords(number - 100)}`;
  if (number < 30) return TERM_UNITS[number];
  const units = number % 10;
  return units ? `${TERM_TENS[Math.floor(number / 10)]} y ${TERM_UNITS[units]}` : TERM_TENS[number / 10];
}

const comparableWords = (words) => words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
  // "un" and "veintiún" are also correct before "meses".
  .replace(/\bun$/, 'uno').replace(/veintiun$/, 'veintiuno');

function readTerm(value) {
  const match = /^(\p{L}[\p{L}\s]*?)\s*\(\s*(\d{1,4})\s*\)(?:\s*meses)?\.?$/iu.exec(toSingleLine(value));
  if (!match) return { problem: 'Escríbala en letras y números, por ejemplo: veinticuatro (24).' };
  const number = Number(match[2]);
  if (number < 1 || number > MAX_TERM) return { problem: `Escriba una vigencia de 1 a ${MAX_TERM} meses.` };
  if (comparableWords(match[1]) !== termWords(number)) return { problem: `Las letras no coinciden con el número: ${number} se escribe «${termWords(number)}».` };
  return { text: `${match[1]} (${number})` };
}

/** Term in words and figures, such as "veinticuatro (24)". Returns '' for anything else. */
export const formatTerm = (value) => readTerm(value).text || '';
export const termProblem = (value) => readTerm(value).problem || '';

export function formatFieldValue(definition, value) {
  if (definition.singleLine) return cleanAct(value);
  switch (definition.type) {
    case 'date': return formatLongDate(value);
    case 'list': return formatList(value);
    case 'money': return formatMoney(value);
    case 'term': return formatTerm(value);
    case 'select': {
      const option = definition.options.find((entry) => entry.value === value);
      return option ? option.text || option.label : '';
    }
    default: {
      const trimmed = String(value ?? '').trim();
      // The template adds the punctuation that follows these texts.
      return definition.trimEnd ? trimmed.replace(/[\s.,;:]+$/, '') : trimmed;
    }
  }
}

const WORD_UNITS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
  'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const WORD_TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const WORD_HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

/** Spanish words for 0 to 999, as a count of days is written: 67 → "sesenta y siete". */
export function numberToSpanishWords(number) {
  if (!Number.isInteger(number) || number < 0 || number > 999) return '';
  if (number === 100) return 'cien';
  const hundreds = Math.floor(number / 100);
  const rest = number % 100;
  const restWords = rest < 30 ? WORD_UNITS[rest] : `${WORD_TENS[Math.floor(rest / 10)]}${rest % 10 ? ` y ${WORD_UNITS[rest % 10]}` : ''}`;
  if (!hundreds) return restWords;
  return rest ? `${WORD_HUNDREDS[hundreds]} ${restWords}` : WORD_HUNDREDS[hundreds];
}

/** Legal term to resolve a request, in business days, before any extension. */
export const LEGAL_TERM_DAYS = 45;

/** Business days of an extension, read from "22" or "veintidós (22)": the last number written. */
function extensionDays(value) {
  const numbers = String(value ?? '').match(/\d+/g);
  return numbers ? Number(numbers[numbers.length - 1]) : null;
}

/** The legal term plus the extension, as the act writes it: "sesenta y siete (67)". */
export function extendedTerm(value) {
  const days = extensionDays(value);
  if (days === null) return '';
  const total = LEGAL_TERM_DAYS + days;
  const words = numberToSpanishWords(total);
  return words ? `${words} (${total})` : '';
}

/** Named presentation filters that a template can apply: {{fRes|mayusculas}} */
/** Article before the act: "un" for a recognition or an intervention (or no act yet), else "una". */
export function actArticle(act) {
  const text = String(act ?? '').normalize('NFD').replace(/\p{M}/gu, '');
  if (!text.trim()) return 'un';
  return /\b(?:reconocimiento|intervencion)\b/i.test(text) ? 'un' : 'una';
}

export const FILTERS = {
  mayusculas: (definition, value) => formatFieldValue(definition, value).toUpperCase(),
  corta: (definition, value) => formatShortDate(value),
  corto: (definition, value) => formatFieldValue(definition, value).split('-').pop().trim(),
  // {{dPror|plazo}}: the legal term plus these extension days.
  plazo: (definition, value) => extendedTerm(value),
  // {{tipoModalidad|articulo}}: "un" for a recognition or an intervention, "una" for a licence.
  articulo: (definition, value) => actArticle(formatFieldValue(definition, value)),
  // {{abogadoRevisor|sinAbg}}: the template already writes "Abg.", so a name saved with it is not repeated.
  sinAbg: (definition, value) => formatFieldValue(definition, value).replace(/^abg\.?\s+/i, ''),
};

/** Short fingerprint used to know whether a confirmed text has changed, without storing it. */
export function fingerprint(value) {
  let high = 0xdeadbeef;
  let low = 0x41c6ce57;
  for (const character of String(value)) {
    const code = character.codePointAt(0);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909);
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909);
  return (4294967296 * (2097151 & low) + (high >>> 0)).toString(36);
}

/** "11/2014" -> "Acuerdo 011/2014". Any other saved text is printed as it is. */
export function formatPot(value) {
  const raw = String(value ?? '').trim() || '011/2014';
  const match = /^(?:acuerdo\s+)?(\d{1,3})\s*\/\s*(\d{4})$/i.exec(raw);
  if (match) return `Acuerdo ${match[1].padStart(3, '0')}/${match[2]}`;
  return raw;
}

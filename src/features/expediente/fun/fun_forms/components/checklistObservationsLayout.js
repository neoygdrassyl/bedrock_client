/**
 * Pure text-layout helpers for the observations block of the FUN checklist PDF. They take a `measure`
 * function (text -> width in pt) so they can be tested without pdf-lib.
 */

/** Collapses a doubled period ("..") into one, keeping ellipses ("...") intact. */
export function collapseRepeatedPeriods(text) {
  return String(text ?? '').replace(/\.{2,}/g, (run) => (run.length === 2 ? '.' : run));
}

/** Normalizes line breaks and tabs that the standard PDF fonts cannot encode. */
export function normalizeObservationText(text) {
  return collapseRepeatedPeriods(String(text ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, ' '));
}

function breakLongWord(word, maxWidth, measure) {
  const parts = [];
  let current = '';
  for (const char of word) {
    if (current && measure(current + char) > maxWidth) {
      parts.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * Greedy word wrap by real rendered width. Explicit line breaks are kept (an empty paragraph stays
 * as an empty line); a single word wider than `maxWidth` is broken by characters.
 */
export function wrapTextByWidth(text, maxWidth, measure) {
  const lines = [];
  String(text ?? '').split('\n').forEach((paragraph) => {
    const words = paragraph.split(' ').filter((word) => word !== '');
    if (words.length === 0) {
      lines.push('');
      return;
    }
    let current = '';
    words.forEach((word) => {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
        return;
      }
      if (current) lines.push(current);
      if (measure(word) <= maxWidth) {
        current = word;
        return;
      }
      const pieces = breakLongWord(word, maxWidth, measure);
      current = pieces.pop() || '';
      lines.push(...pieces);
    });
    lines.push(current);
  });
  return lines;
}

/** How many baselines fit from `topY` down to `minY` (inclusive) at the given step. */
function capacity(topY, minY, step) {
  return Math.floor((topY - minY) / step + 1e-9) + 1;
}

/**
 * Fits `lines` (baselines from `topY` downwards) so that no baseline goes below `minY`. Uses `step`
 * when everything fits, otherwise tightens the step down to `minStep`; whatever still does not fit
 * is returned in `overflow`.
 */
export function layoutObservationLines(lines, { topY, minY, step, minStep = step }) {
  const total = lines.length;
  if (total <= capacity(topY, minY, step)) return { step, fitted: lines, overflow: [] };
  if (total <= capacity(topY, minY, minStep)) {
    return { step: Math.max(minStep, (topY - minY) / (total - 1)), fitted: lines, overflow: [] };
  }
  const fits = capacity(topY, minY, minStep);
  return { step: minStep, fitted: lines.slice(0, fits), overflow: lines.slice(fits) };
}

/** Splits `lines` into pages of `perPage` lines (at least one line per page). */
export function paginateLines(lines, perPage) {
  const size = Math.max(1, perPage);
  const pages = [];
  for (let i = 0; i < lines.length; i += size) pages.push(lines.slice(i, i + size));
  return pages;
}

/** Layout constants of the observations block (points, PDF coordinates from the bottom-left). */
export const OBSERVATIONS_LAYOUT = Object.freeze({
  x: 46,
  maxWidth: 520,
  fontSize: 7,
  // 2022 template, last page: keep every baseline above the reviewer footer (name at y=83).
  template2022: Object.freeze({
    topY: 195, minY: 100, step: 11.35, minStep: 8,
    // Inside the box borders (x 30.8-31.2 / 581.4-581.8): the template rules sit between y=137 and y=194.
    ruledLinesCover: Object.freeze({ x: 31.3, y: 130, width: 550, height: 67 }),
  }),
  // Legacy template: positions unchanged, no line cap (its lower limit is not known reliably).
  legacy: Object.freeze({ topY: 301, step: 15.25 }),
  // Appended blank letter page for the lines that do not fit.
  continuation: Object.freeze({ titleY: 750, titleSize: 11, topY: 725, minY: 50, step: 11.35 }),
});

/** Bottom-right "n/total" page label of the 2022 template. */
export const PAGE_LABEL_LAYOUT = Object.freeze({
  rightX: 580.7,
  baselineY: 37.5,
  fontSize: 9,
  // White box that hides the template's static "n/7" label.
  cover: Object.freeze({ x: 562, y: 32.5, width: 21.5, height: 19 }),
});

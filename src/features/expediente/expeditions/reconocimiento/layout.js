/**
 * PDF options of the recognition format. Values are never read from the saved resolution or
 * from the form.
 *
 * `layout` enables the exact page layout (generate-docs.reconocimiento-f.js in the backend),
 * which then ignores the remaining values. A backend that does not know it uses those values,
 * so they reserve enough space for the real height of the header.
 */
const HEADER_TOP = 1.45; // cm; Chromium draws its header about 0.52 cm below this position
const HEADER_START = 19.77; // mm
const GAP_AFTER_HEADER = 7.28; // mm
const SAFETY = 3; // mm, for differences between the fonts of the browser and of the service
const DEFAULT_HEADER_HEIGHT = 54.3; // mm
const MM_PER_PX = 25.4 / 96;

export const RECOGNITION_LAYOUT_ID = 'reconocimiento-f';

/** Paper of the PDF. The values are the ones the backend accepts in `margins.pageSize`. */
export const PAGE_SIZE_OPTIONS = Object.freeze([
  { value: 'legal', label: 'Oficio' },
  { value: 'letter', label: 'Carta' },
]);
export const DEFAULT_PAGE_SIZE = 'legal';

/** Real height, in millimetres, of the header of a built document. */
export function measureHeader(html) {
  const header = /<custom-header>([\s\S]*?)<\/custom-header>/.exec(html)?.[1] || '';
  const sheet = document.createElement('div');
  sheet.style.cssText = 'position:absolute;visibility:hidden;left:-10000px;top:0;width:215.9mm';
  // Isolated so that the header styles do not reach the page.
  const root = sheet.attachShadow({ mode: 'open' });
  root.innerHTML = header;
  document.body.appendChild(sheet);
  const height = (root.querySelector('.rec-header-box')?.getBoundingClientRect().height || 0) * MM_PER_PX;
  sheet.remove();
  return Math.max(height, DEFAULT_HEADER_HEIGHT);
}

export function recognitionMargins(headerHeight = DEFAULT_HEADER_HEIGHT, pageSize = DEFAULT_PAGE_SIZE) {
  const bodyStart = (HEADER_START + headerHeight + GAP_AFTER_HEADER + SAFETY) / 10;
  return {
    layout: RECOGNITION_LAYOUT_ID,
    // A backend without this option prints legal size, the default.
    pageSize: PAGE_SIZE_OPTIONS.some((option) => option.value === pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
    top: HEADER_TOP,
    topHeader: Number((bodyStart - HEADER_TOP).toFixed(2)),
    bottom: 2.7,
    left: 1.477,
    right: 1.3,
    r_pagesn: 1,
    font_size_body: 10.5,
    font_size_header: 11,
    logo_pages: 'par',
    distance_icon_x: 81,
    distance_icon_y: 100,
  };
}

export const AUTHENTICITY_OPTIONS = Object.freeze([
  { value: 'Original', label: 'Original' },
  { value: 'Copia', label: 'Copia' },
  { value: 'Vacio', label: 'Vacío' },
]);

/** Signature lines under the curador's name. '' means the person has not chosen yet. */
export const SIGNATURE_OPTIONS = Object.freeze([
  { value: 'both', label: 'Proyectado y Revisado', lines: ['reviewerProjected', 'reviewerReviewed'] },
  { value: 'projected', label: 'Solo Proyectado', lines: ['reviewerProjected'] },
  { value: 'reviewed', label: 'Solo Revisado', lines: ['reviewerReviewed'] },
]);

export const signatureLines = (signature) => SIGNATURE_OPTIONS.find((option) => option.value === signature)?.lines || [];

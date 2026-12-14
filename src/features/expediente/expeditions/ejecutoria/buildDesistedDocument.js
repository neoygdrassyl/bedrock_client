import { escapeHtml, formatLongDate, formatPot, formatShortDate, toIsoDate } from '../reconocimiento/format';
import { HEADER_CSS } from '../reconocimiento/buildDocument';
import { signatureLines } from '../reconocimiento/layout';

/**
 * Desisted executory act ("EJECUTORIA MODELO DESISTIDO"), measured on the approved Word:
 * oficio page, margins 61.9 / 28.01 / 30 / 30 mm (top, right, bottom, left).
 * The reconocimiento-f page layout of the backend prints the body 14.77 mm from the left edge
 * and 13 mm from the right one, so the padding below moves the text to the Word margins.
 * Sizes use !important and extra specificity because a PDF service without that layout injects
 * its own sizes.
 */
export const DESISTED_CSS = `
.eje-doc{box-sizing:border-box;width:188.13mm;padding:0 15.01mm 0 15.23mm;font-family:'Arial Narrow',Arial,sans-serif;color:#000}
.eje-doc p.eje-p{margin:0;font-size:11pt !important;line-height:12.62pt !important;text-align:justify;orphans:2;widows:2}
.eje-doc p.eje-p b{font-weight:700;font-size:inherit !important}
.eje-doc p.eje-center{text-align:center}
.eje-doc p.eje-officer{font-size:14pt !important;line-height:16.07pt !important;font-weight:700}
.eje-doc p.eje-name{font-size:12pt !important;line-height:13.77pt !important;font-weight:700}
.eje-doc p.eje-call{font-size:7pt !important;line-height:8.03pt !important;font-weight:700}
.eje-doc p.eje-exact{line-height:11pt !important;text-align:left}
.eje-doc p.eje-p span.eje-sub{font-size:7.33pt !important;vertical-align:sub}
.eje-doc .eje-together{break-inside:avoid}
.eje-doc .rec-missing{background:#fff3cd;color:#664d03;font-weight:700}
`;

// Columns and rows of the header table of the Word, in millimetres.
const HEADER_COLUMNS = [43.24, 30.03, 30.01, 32.51, 45.02];
const HEADER_ROWS = { label: 5.19, act: 19.9, line: 5.15 };
const EXTRA_HEADER_CSS = `table.rec-header.eje-header{width:${HEADER_COLUMNS.reduce((sum, width) => sum + width, 0).toFixed(2)}mm !important}
table.rec-header td.eje-state{font-size:12pt !important;font-weight:700}`;

// Empty lines of the Word: a default line (Times New Roman 10 pt) and an exact 11 pt line.
const DEFAULT_LINE = 4.06;
const EXACT_LINE = 3.88;

const clean = (value) => String(value ?? '').trim();
const missingMark = (label) => `<span class="rec-missing">[${escapeHtml(label)}]</span>`;
/** Escaped value, or a visible mark when the system has no value. */
const value = (text, label) => (clean(text) ? escapeHtml(clean(text)) : missingMark(label));
const bold = (html) => `<b>${html}</b>`;

/** "68001-1-26-0103" -> "0103". The resolution format prints its number the same way. */
export const shortResolutionNumber = (number) => clean(number).split('-').pop().trim();

/** 2026-05-12 -> 12-05-2026, as the Word prints the issue date in the header. */
const dashedDate = (date) => (toIsoDate(date) ? toIsoDate(date).split('-').reverse().join('-') : '');

/**
 * Agreement of the POT quoted by the body. The backend configuration gives it as
 * { n: '028', yy: 2003, pot: 'POT' }; without it, the POT of the header ("11/2014") is used.
 */
export function legalPot(configured, headerPot) {
  if (clean(configured?.n) && clean(configured?.yy)) {
    return { number: clean(configured.n), year: clean(configured.yy), name: clean(configured.pot) || 'POT' };
  }
  const match = /(\d{1,3})\s*\/\s*(\d{4})/.exec(clean(headerPot));
  return match ? { number: match[1].padStart(3, '0'), year: match[2], name: 'POT' } : null;
}

/** Labels of the values the system does not have. The document must not be issued without them. */
export function missingValues(input) {
  const checks = [
    [input.act, 'Tipo y modalidad'],
    [input.filingId, 'Número de radicación'],
    [input.resolution?.number, 'Número de la resolución'],
    [toIsoDate(input.resolution?.date), 'Fecha de la resolución'],
    [input.property?.predial, 'Número predial'],
    [input.property?.matricula, 'Matrícula inmobiliaria'],
    [input.property?.direccion, 'Dirección'],
    [(input.holders || []).some((holder) => clean(holder.name)), 'Titulares'],
    [toIsoDate(input.dates?.executoryOn), 'Fecha de ejecutoria'],
    [toIsoDate(input.dates?.issuedOn), 'Fecha de expedición'],
  ];
  return checks.filter(([present]) => !present).map(([, label]) => label);
}

function renderHeader({ act, filingId, resolution, pot, dates, authenticity }) {
  const resolutionText = `RESOLUCIÓN ${value(shortResolutionNumber(resolution.number), 'Número')} DEL ${value(formatLongDate(resolution.date).toUpperCase(), 'Fecha de la resolución')}`;
  const mark = authenticity === 'Vacio' ? '' : escapeHtml(clean(authenticity).toUpperCase());
  const row = (height, ...cells) => `<tr style="height:${height}mm">${cells.join('')}</tr>`;
  const free = '<td class="rec-free"></td>';
  const { label, act: actHeight, line } = HEADER_ROWS;
  return `<custom-header><style>${HEADER_CSS}${EXTRA_HEADER_CSS}</style><div class="rec-header-box"><table class="rec-header eje-header"><colgroup>${HEADER_COLUMNS.map((width) => `<col style="width:${width}mm">`).join('')}</colgroup><tbody>${[
    row(label, '<td colspan="3">Tipo y modalidad de licencia urbanística</td>', '<td>Estado</td>', free),
    row(actHeight, `<td colspan="3" class="rec-act">${value(act, 'Tipo y modalidad')}</td>`, '<td class="eje-state">EJECUTORIADA</td>', free),
    row(line, `<td rowspan="2" class="rec-strong">${resolutionText}</td>`, '<td colspan="2">Número único de radicación</td>', `<td rowspan="4" class="rec-strong">Conforme al\nPOT ${escapeHtml(formatPot(pot))}</td>`, free),
    row(line, `<td colspan="2" class="rec-strong">ID ${value(filingId, 'Radicación')}</td>`, free),
    row(line, '<td rowspan="2" class="rec-strong">Actuación urbanística.</td>', '<td>Desistida</td>', '<td>Ejecutoria</td>', free),
    row(line, `<td class="rec-strong">${value(formatShortDate(resolution.date), 'Fecha')}</td>`, `<td class="rec-strong">${value(dashedDate(dates.issuedOn), 'Fecha')}</td>`, `<td class="rec-free">${mark}</td>`),
  ].join('')}</tbody></table></div></custom-header>`;
}

const paragraph = (className, html, after = 0) => `<p class="eje-p${className ? ` ${className}` : ''}"${after ? ` style="margin-bottom:${after}mm"` : ''}>${html}</p>`;

function holdersText(holders) {
  const named = holders.filter((holder) => clean(holder.name));
  if (!named.length) return missingMark('Titulares');
  return named.map((holder) => (clean(holder.document)
    ? `${bold(escapeHtml(clean(holder.name)))} identificado con ${bold(escapeHtml(clean(holder.document)))}`
    : bold(escapeHtml(clean(holder.name))))).join(', ');
}

/**
 * Single builder for DESCARGAR PDF and EDITAR PDF. Every value typed by a person or read from
 * the system is escaped; a value the system does not have is printed as a visible mark.
 * @param {object} input
 * @param {object} input.officer job, dir, titles, call, city and signature_job of the curador
 * @param {string} input.act type and modality of the request
 * @param {string} input.filingId id_public of the expediente
 * @param {{number: string, date: string}} input.resolution resolution that declared the desistance
 * @param {{predial: string, matricula: string, direccion: string, barrio: string}} input.property
 * @param {{name: string, document: string}[]} input.holders
 * @param {{executoryOn: string, issuedOn: string}} input.dates ISO dates
 * @param {string} input.pot POT of the header, such as "11/2014"
 * @param {{number: string, year: string, name: string} | null} input.agreement POT quoted by the body
 * @param {string} input.reviewer lawyer printed in the Proyectado/Revisado lines
 * @param {string} input.signature 'both', 'projected' or 'reviewed'
 * @param {string} input.authenticity 'Original', 'Copia' or 'Vacio'
 */
export function buildDesistedDocument(input) {
  const { officer, act, filingId, resolution, property, holders = [], dates, agreement, reviewer, signature } = input;
  const city = value(officer.city, 'Municipio');
  const actHtml = value(act, 'Tipo y modalidad');
  const named = holders.filter((holder) => clean(holder.name));
  const agreementText = agreement
    ? `el Acuerdo Municipal ${escapeHtml(agreement.number)} de ${escapeHtml(agreement.year)} mediante el cual se adoptó el ${escapeHtml(agreement.name)} del municipio de ${city}`
    : `el ${missingMark('Acuerdo del POT')} del municipio de ${city}`;
  const barrio = clean(property.barrio) ? ` barrio ${escapeHtml(clean(property.barrio))}` : '';
  const resolutionText = `RESOLUCIÓN ${value(shortResolutionNumber(resolution.number), 'Número de la resolución')} DEL ${value(formatLongDate(resolution.date).toUpperCase(), 'Fecha de la resolución')}`;
  const lines = reviewer ? signatureLines(signature) : [];
  const reviewerLine = (label) => paragraph('eje-exact', `<span class="eje-sub">${label}: ${escapeHtml(clean(reviewer))}</span>`);

  const callLines = clean(officer.call).split(/\n+/).map(clean).filter(Boolean);
  const body = [
    paragraph('eje-center eje-officer', escapeHtml(clean(officer.job))),
    paragraph('eje-center eje-name', escapeHtml(`${clean(officer.titles)} ${clean(officer.dir)}`.trim())),
    ...callLines.map((line, index) => paragraph('eje-center eje-call', escapeHtml(line), index === callLines.length - 1 ? DEFAULT_LINE : 0)),
    paragraph('', `${bold(`El ${escapeHtml(clean(officer.job))} ${escapeHtml(clean(officer.dir).toUpperCase())}`)} en uso de sus facultades legales, derivadas de los actos de posesión y nombramiento y de las facultades legales conferidas por las leyes: Ley 9 de 1989; Ley 388 de 1997; Ley 400 de 1997, Ley 810 de 2003, Ley 1796 de 2016; los decretos nacionales: Decreto 1077 de 2015 y sus decretos modificatorios que reglamenta el sector de vivienda, ciudad y territorio y en particular aquellos que establecen las condiciones para el estudio y expedición de la licencias urbanísticas; Decreto 926 de 2010 y sus decretos modificatorios del Reglamento Colombiano de Construcción Sismorresistente NSR-10 y ${agreementText}${bold('.')}`, EXACT_LINE * 2),
    paragraph('eje-center', bold('DECLARA'), DEFAULT_LINE),
    paragraph('', `${bold('DESISTIDA')} la solicitud ${bold(`${actHtml} ID ${value(filingId, 'Radicación')}`)}, para el inmueble identificado con el número predial ${bold(value(property.predial, 'Número predial'))}, matrícula inmobiliaria ${bold(value(property.matricula, 'Matrícula inmobiliaria'))} y nomenclatura ${bold(`${value(property.direccion, 'Dirección')}${barrio}`)} del municipio de ${bold(city)}. Solicitada por ${holdersText(holders)}. Actuando en calidad de ${named.length > 1 ? 'propietarios' : 'propietario'} del inmueble, mediante la ${bold(resolutionText)}, la solicitud de ${bold(actHtml)}, la cual se encuentra ${bold('EJECUTORIADA')}, al haber concluido los términos de ley y agotarse los recursos el día ${value(formatLongDate(dates.executoryOn), 'Fecha de ejecutoria')}.`, EXACT_LINE * 2),
  ];
  // The signature never prints alone on a page.
  const closing = `<div class="eje-together">${[
    paragraph('eje-exact', `Notifíquese y cúmplase. Expedida en ${city}, el ${value(formatLongDate(dates.issuedOn), 'Fecha de expedición')}.`, EXACT_LINE * 7),
    paragraph('eje-exact', bold(escapeHtml(`${clean(officer.titles)} ${clean(officer.dir)}`.trim()))),
    paragraph('eje-exact', bold(escapeHtml(clean(officer.signature_job || officer.job)))),
    lines.includes('reviewerProjected') ? reviewerLine('Proyectado') : '',
    lines.includes('reviewerReviewed') ? reviewerLine('Revisado') : '',
  ].join('')}</div>`;

  const header = renderHeader(input);
  // The title is inside the document because Jodit wraps loose head tags in an empty paragraph.
  return `<style>html,body{margin:0;padding:0}${DESISTED_CSS}</style><div class="document eje-doc"><title>Ejecutoria</title>${header}${body.join('')}${closing}</div>`;
}

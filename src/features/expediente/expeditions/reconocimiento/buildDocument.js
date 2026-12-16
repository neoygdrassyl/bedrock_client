import { escapeHtml, FILTERS, formatFieldValue, formatPot, letter } from './format';
import { blockParts, documentFacts, entryText, listBlocks, visibleParts } from './state';
import { signatureLines } from './layout';
import { renderTechnicalTables } from './technicalTables';

const MAX_UNBROKEN_ROWS = 15;
const BLANK_LINE = 4.25; // mm, one empty line of the Word
const LINE_HEIGHT = 1.1476; // Word single spacing for Arial Narrow
const DEFAULT_SIZE = 10.5;

/**
 * Scoped to .rec-doc. Sizes use !important and extra specificity because a PDF service without
 * this layout injects its own sizes. Measures come from the Word render, in millimetres.
 */
export const DOCUMENT_CSS = `
.rec-doc{box-sizing:border-box;width:188.1mm;padding:0 1.23mm;font-family:'Arial Narrow',Arial,sans-serif;font-size:10.5pt;line-height:12.05pt;color:#000;text-align:justify}
.rec-doc *,.rec-doc p{box-sizing:border-box}
.rec-doc p.rec-p{position:relative;margin:0;font-size:10.5pt !important;line-height:12.05pt !important;text-align:justify;white-space:pre-line;orphans:2;widows:2}
.rec-doc p.rec-p b,.rec-doc p.rec-p i,.rec-doc p.rec-p u,.rec-doc p.rec-p span{font-size:inherit !important}
.rec-doc b{font-weight:700}
.rec-doc u{text-decoration:underline}
.rec-doc p.rec-p .rec-marker{position:absolute;top:0;white-space:nowrap}
.rec-doc .rec-together{break-inside:avoid}
.rec-doc table.rec-table{width:100%;max-width:none;margin:0;table-layout:fixed;border-collapse:collapse;color:#000;background:transparent}
/* Articles 1-3 keep the previous format: silver header, light grey borders, data aligned left. */
.rec-doc table.rec-table td{border:.5pt solid #ccc;padding:.5mm 1.5mm;text-align:left;vertical-align:middle;font-size:9pt !important;line-height:10.35pt;overflow-wrap:anywhere}
.rec-doc table.rec-table{margin-top:1.5mm}
.rec-doc table.rec-table+table.rec-table{margin-top:-.5pt}
.rec-doc table.rec-table.rec-plain td{border:0}
.rec-doc table.rec-table tr.rec-head td{text-align:center;background:#c0c0c0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rec-doc table.rec-table td.rec-top{vertical-align:top}
.rec-doc table.rec-table tr{break-inside:avoid}
.rec-doc table.rec-table tr.rec-head{break-after:avoid}
.rec-doc table.rec-table td b,.rec-doc table.rec-table td span{font-size:inherit !important}
.rec-doc .rec-tech{width:179.28mm;margin-left:6.36mm}
.rec-doc table.rec-grid{width:100%;max-width:none;table-layout:fixed;border-collapse:collapse;margin:0;color:#000;background:transparent}
/* Technical tables: grey title bar, light column headers, grey row labels and centred values. */
.rec-doc table.rec-grid td{border:.5pt solid #8a8a8a;padding:.4mm 1.23mm;text-align:center;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:8.5pt !important;line-height:10pt;overflow-wrap:break-word}
.rec-doc table.rec-grid td b,.rec-doc table.rec-grid td span{font-size:inherit !important}
.rec-doc table.rec-grid tr.rec-title td{background:#e6e6e6;font-weight:700;text-align:left;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rec-doc table.rec-grid tr.rec-colhead td{background:#f4f4f4;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rec-doc table.rec-grid tr.rec-sub td{font-weight:700;text-align:left}
.rec-doc table.rec-grid td.rec-label{text-align:left}
.rec-doc table.rec-grid td.rec-left{text-align:left}
.rec-doc table.rec-grid tr{break-inside:avoid}
.rec-doc table.rec-areas{break-inside:avoid}
.rec-doc .rec-cols{display:flex;justify-content:space-between;align-items:stretch;margin-top:3mm;break-inside:avoid}
.rec-doc .rec-cols>div{width:calc((100% - 3mm) / 2);display:flex;flex-direction:column}
/* Fills the gap under the shorter column. A small gap joins the box to the last table; a gap
   under 4 mm prints nothing. */
.rec-doc .rec-blank{flex:1 1 0;position:relative;overflow:hidden;container-type:size}
.rec-doc .rec-blank>div{position:absolute;inset:3mm 0 0 0;border:.5pt solid #8a8a8a;display:flex;align-items:center;justify-content:center;font-family:Arial,Helvetica,sans-serif;font-size:8.5pt !important;font-weight:700}
@container (max-height:9mm){.rec-doc .rec-blank>div{inset:0;border-top:none}}
@container (max-height:4mm){.rec-doc .rec-blank>div{display:none}}
.rec-doc .rec-cols table.rec-grid+table.rec-grid{margin-top:3mm}
.rec-doc .rec-missing{background:#fff3cd;color:#664d03;font-weight:700}
.rec-doc .rec-header-box{margin:0 0 7.28mm 3.98mm}
`;

// The PDF service moves the header to another document, so its styles travel inside it. The
// margin of .rec-header-box is the one a service without this layout needs.
export const HEADER_CSS = `
.rec-header-box{margin:0 0 0 10.6mm}
table.rec-header{width:177.5mm !important;max-width:none;margin:0;table-layout:fixed;border-collapse:collapse;color:#000;background:transparent}
table.rec-header td{border:.5pt solid #000;padding:0 1.9mm !important;text-align:center;vertical-align:middle;white-space:pre-line;font-family:'Arial Narrow',Arial,sans-serif;font-size:11pt !important;line-height:12.62pt !important;overflow-wrap:anywhere}
table.rec-header td span{font-size:inherit !important;line-height:inherit !important}
table.rec-header td.rec-strong{font-weight:700}
table.rec-header td.rec-act{font-weight:700;color:#fff;background:#808080;-webkit-print-color-adjust:exact;print-color-adjust:exact}
table.rec-header td.rec-top{vertical-align:top}
table.rec-header td.rec-state{padding-bottom:4.45mm !important}
table.rec-header td.rec-free{border:0;font-weight:700;vertical-align:bottom}
.rec-missing{background:#fff3cd;color:#664d03;font-weight:700}
`;

const missingMark = (label, attributes = '') => `<span class="rec-missing"${attributes}>[${escapeHtml(label)}]</span>`;

/**
 * Turns template texts into HTML. A template can only use {{markers}}, **bold**, __italic__ and
 * ++underline++, and it is read in a single pass, so text typed by a person is never interpreted.
 */
function createRenderer(template, draft, fields, context, interactive) {
  const marker = (name, filter, scope) => {
    if (Object.prototype.hasOwnProperty.call(scope, name)) {
      const entry = scope[name];
      if (!entry?.missing) return escapeHtml(entry);
      return missingMark(entry.missing);
    }
    const definition = template.fieldsByKey[name];
    if (definition) {
      const attributes = interactive ? ` data-field="${name}"` : '';
      const value = fields[name].value;
      const formatted = filter ? FILTERS[filter](definition, value) : formatFieldValue(definition, value);
      return formatted ? `<span${attributes}>${escapeHtml(formatted)}</span>` : missingMark(definition.label, attributes);
    }
    const derived = template.derived[name];
    if (derived?.block) {
      const target = context.blocks.find(({ block, included }) => included && block.id === derived.block);
      return target ? render(derived.text, { ordinal: target.ordinal }) : render(derived.textMissing);
    }
    if (derived) return render(entryText(draft, derived));
    throw new Error(`La plantilla usa un marcador desconocido: ${name}`);
  };
  const render = (text, scope = {}) => {
    const open = { b: false, i: false, u: false };
    const toggle = (tag) => {
      open[tag] = !open[tag];
      return open[tag] ? `<${tag}>` : `</${tag}>`;
    };
    return String(text ?? '').split(/(\{\{[\w.]+(?:\|\w+)?\}\}|\*\*|__|\+\+)/).map((chunk) => {
      if (chunk === '**') return toggle('b');
      if (chunk === '__') return toggle('i');
      if (chunk === '++') return toggle('u');
      const match = /^\{\{([\w.]+)(?:\|(\w+))?\}\}$/.exec(chunk);
      return match ? marker(match[1], match[2], { ...context.values, ...scope }) : escapeHtml(chunk);
    }).join('');
  };
  return render;
}

/** List numbering comes from the position of the printed parts. */
function createCounters() {
  let values = [0, 0, 0];
  const format = (pattern) => pattern
    .replace(/\{a1\}/g, letter(Math.max(values[0] - 1, 0)))
    .replace(/\{([123])\}/g, (_, level) => String(values[level - 1]));
  return {
    reset: () => { values = [0, 0, 0]; },
    next(style) {
      if (style.reset) values = [0, 0, 0];
      if (style.level) values = values.map((value, index) => (index < style.level - 1 ? value : index === style.level - 1 ? value + 1 : 0));
      return style.marker ? format(style.marker) : '';
    },
    inline: (style) => (style.inlineMarker ? format(style.inlineMarker) : ''),
  };
}

const splitParagraphs = (value) => String(value ?? '').split(/\n+/).map((entry) => entry.trim()).filter(Boolean);

function createDocumentWriter({ template, draft, fields, people, technical, system, resolutive, context, render, interactive }) {
  const counters = createCounters();

  const paragraph = (part, html, after) => {
    const style = template.styles[part.style];
    const size = part.size || style.size || DEFAULT_SIZE;
    const marker = counters.next(style);
    const inline = counters.inline(style);
    const css = [
      size !== DEFAULT_SIZE && `font-size:${size}pt !important;line-height:${(size * LINE_HEIGHT).toFixed(2)}pt !important`,
      style.textAt && `padding-left:${style.textAt}mm`,
      style.align && `text-align:${style.align}`,
      style.underline && 'text-decoration:underline',
      style.bold && 'font-weight:700',
      (style.keep || part.keep) && 'break-after:avoid',
      part.before && `margin-top:${part.before}mm`,
      after && `margin-bottom:${after}mm`,
    ].filter(Boolean).join(';');
    const body = style.innerSize ? `<span style="font-size:${style.innerSize}pt !important">${html}</span>` : html;
    const markerHtml = marker && `<span class="rec-marker" style="left:${style.markerAt}mm">${style.markerBold ? `<b>${marker}</b>` : marker}</span>`;
    return `<p class="rec-p"${css ? ` style="${css}"` : ''}>${markerHtml}${escapeHtml(inline)}${body}</p>`;
  };

  /** A part with `split` prints one paragraph, with its own number, per line of its value. */
  const splitHtml = (part, scope) => {
    const name = /^\{\{([\w.]+)\}\}$/.exec(entryText(draft, part))?.[1];
    const value = template.fieldsByKey[name] ? fields[name].value : context.values[name];
    const lines = splitParagraphs(value);
    if (!lines.length) return [render(entryText(draft, part), scope)];
    const attributes = interactive && template.fieldsByKey[name] ? ` data-field="${name}"` : '';
    return lines.map((line) => `<span${attributes}>${escapeHtml(line)}</span>`);
  };

  const tableScopes = (row) => {
    if (!row.repeat) return [{}];
    const rows = row.repeat === 'titulares' ? people.holders : people.professionals;
    const entry = (value, label) => value || { missing: label };
    const labels = { role: 'Calidad', name: 'Nombre', document: 'Documento' };
    return (rows.length ? rows : [{ role: '', name: '', document: '' }]).map((person, index) => ({
      'persona.calidad': entry(person.role, rows.length || index ? labels.role : row.label),
      'persona.nombre': entry(person.name, labels.name),
      'persona.documento': entry(person.document, labels.document),
    }));
  };

  /** Article 1: the rows come from the system, or from a saved table with other columns. */
  const propertyTable = (table) => {
    const { property } = resolutive;
    const width = table.widths.reduce((sum, value) => sum + value, 0);
    const literal = (cells, height) => ({ height, literal: cells });
    const identifiers = { predial: 'Número predial', matricula: 'Matrícula inmobiliaria', direccion: 'Dirección' };
    const rows = property.rows
      ? (height) => property.rows.map((row) => literal(['number', 'predial', 'matricula', 'direccion', 'barrio', 'area'].map((key) => row[key] || (identifiers[key] ? { missing: identifiers[key] } : '')), height))
      : (height) => property.cells.map((cells) => literal(cells, height));
    return {
      widths: property.rows ? table.widths : property.header.map(() => width / property.header.length),
      header: property.rows ? table.header : { ...table.header, cells: property.header },
      rows: table.rows.flatMap((row) => {
        if (row.property) return rows(row.height);
        if (row.propertyTotal) return property.total ? [{ ...row, literal: [row.propertyTotal, property.total] }] : [];
        return [row];
      }),
    };
  };

  const renderTable = (table) => {
    const { widths, header, rows } = table.rows.some((row) => row.property) ? propertyTable(table) : table;
    const literalCell = (value) => `<td>${value?.missing ? missingMark(value.missing) : escapeHtml(value)}</td>`;
    const cells = (row, scope) => (row.literal ? row.literal.map(literalCell).join('') : templateCells(row, scope));
    const templateCells = (row, scope) => row.cells.map((text, index) => `<td${row.alignTop?.includes(index) ? ' class="rec-top"' : ''}>${render(text, scope)}</td>`).join('');
    // Consecutive rows with their own widths need their own grid.
    const groups = [{ widths, rows: [] }];
    rows.forEach((row) => {
      if (row.widths) groups.push({ widths: row.widths, rows: [] });
      groups[groups.length - 1].rows.push(row);
    });
    let count = 0;
    const html = groups.map((group, index) => {
      const head = index === 0 && header ? `<tr class="rec-head" style="height:${header.height}mm">${header.cells.map((text) => `<td><b>${escapeHtml(text)}</b></td>`).join('')}</tr>` : '';
      const body = group.rows.flatMap((row) => tableScopes(row).map((scope) => {
        count += 1;
        return `<tr style="height:${row.height}mm">${cells(row, scope)}</tr>`;
      })).join('');
      // Columns in percent, so the table spans exactly the text width.
      const total = group.widths.reduce((sum, width) => sum + width, 0);
      return `<table class="rec-table${table.plain ? ' rec-plain' : ''}"><colgroup>${group.widths.map((width) => `<col style="width:${((width * 100) / total).toFixed(3)}%">`).join('')}</colgroup><tbody>${head}${body}</tbody></table>`;
    }).join('');
    return { html, count };
  };

  const literalHtml = (entry) => (entry.literal || !entry.missing ? escapeHtml(entry.literal) : missingMark(entry.missing));

  const spaced = (html, after) => (after ? `<div style="margin-bottom:${after}mm">${html}</div>` : html);

  /** Writes a list of parts. `lead` goes before the first one. */
  const write = (allParts, { lead = '', scope = {}, endWithBlankLine = false } = {}) => {
    counters.reset();
    // A `system` part is printed, left out or replaced according to the system values.
    const parts = allParts.flatMap((part) => {
      const choice = part.system ? resolutive.parts[part.system] : true;
      if (!choice) return [];
      return [typeof choice === 'string' ? { ...part, literal: choice } : part];
    });
    // A continuation is only joined to the text right before it. Otherwise it is a paragraph.
    const continues = (part, index) => Boolean(part?.append) && index > 0 && !parts[index - 1].free && (!part.appendTo || parts[index - 1].id === part.appendTo);
    let rows = 0;
    const html = parts.map((part, index) => {
      if (continues(part, index)) return '';
      const isLast = parts.slice(index + 1).every((entry, offset) => continues(entry, index + 1 + offset));
      const gap = part.after ?? BLANK_LINE;
      const after = endWithBlankLine && isLast ? Math.max(gap, BLANK_LINE) : gap;
      if (part.table) {
        const table = renderTable(part.table);
        rows += table.count;
        return spaced(table.html, after);
      }
      if (part.technical) {
        if (!technical) return paragraph({ style: 'sectionBody' }, `<i>${escapeHtml(template.technical.pendingPreview)}</i>`, after);
        const tables = renderTechnicalTables(template, technical, system.parts.areasNote);
        return tables ? spaced(`<div class="rec-tech">${tables}</div>`, after) : '';
      }
      const joined = continues(parts[index + 1], index + 1) ? parts[index + 1] : null;
      const next = parts[index + 1];
      // An introduction stays with the table or the numbered list that follows it.
      const introduces = next?.table || next?.technical || (template.styles[part.style].reset && template.styles[next?.style]?.level);
      const styled = introduces ? { ...part, keep: true } : part;
      // The ordinal needs its own line when the considerando starts with a list item.
      const ownLine = index === 0 && lead && template.styles[part.style].level
        ? paragraph({ style: 'p', keep: true }, render(lead, scope).trim(), BLANK_LINE) : '';
      const start = index === 0 && !ownLine ? render(lead, scope) : '';
      if (part.split) {
        const lines = splitHtml(part, scope);
        return ownLine + lines.map((line, position) => paragraph(
          styled,
          (position === 0 ? start : '') + line,
          position < lines.length - 1 ? (part.afterLast === undefined ? BLANK_LINE : gap) : part.afterLast ?? after,
        )).join('');
      }
      const text = [part, joined].filter(Boolean).map((entry) => (entry.literal === undefined ? render(entryText(draft, entry), scope) : literalHtml(entry))).join(' ');
      return ownLine + paragraph(styled, start + text, after);
    }).join('');
    return { html, rows };
  };

  return { write, paragraph };
}

function renderHeader(header, draft, render) {
  const mark = draft.authenticity === 'Vacio' ? '' : escapeHtml(String(draft.authenticity).toUpperCase());
  const row = (height, ...cells) => `<tr style="height:${height}mm">${cells.join('')}</tr>`;
  const free = '<td class="rec-free"></td>';
  return `<custom-header><style>${HEADER_CSS}</style><div class="rec-header-box"><table class="rec-header"><colgroup><col style="width:45.02mm"><col style="width:21.48mm"><col style="width:36mm"><col style="width:32.5mm"><col style="width:42.5mm"></colgroup><tbody>${[
    row(5.42, `<td colspan="3" class="rec-top">${render(header.type)}</td>`, `<td class="rec-top">${render(header.stateLabel)}</td>`, free),
    row(20.15, `<td colspan="3" class="rec-act">${render(header.act)}</td>`, `<td class="rec-strong rec-state">${render(header.state)}</td>`, free),
    // The ID sits right above "Número único de radicación", which labels it.
    ...(header.filedLabel ? [
      row(5.93, `<td rowspan="3" class="rec-strong">${render(header.resolution)}</td>`, `<td>${render(header.filedLabel)}</td>`, `<td>${render(header.legalLabel)}</td>`, `<td rowspan="4" class="rec-strong">${render(header.pot)}</td>`, free),
      row(8.55, `<td class="rec-strong">${render(header.filed)}</td>`, `<td class="rec-strong">${render(header.legal)}</td>`, free),
      row(5.93, `<td colspan="2" class="rec-strong">${render(header.id)}</td>`, free),
      row(5.16, `<td>${render(header.license)}</td>`, `<td colspan="2">${render(header.numberLabel)}</td>`, `<td class="rec-free">${mark}</td>`),
    ] : [
      // Without the dates row (denied resolution): resolution, ID and POT share two rows.
      row(5.93, `<td rowspan="2" class="rec-strong">${render(header.resolution)}</td>`, `<td colspan="2" class="rec-strong">${render(header.id)}</td>`, `<td rowspan="2" class="rec-strong">${render(header.pot)}</td>`, free),
      row(5.93, `<td colspan="2">${render(header.numberLabel)}</td>`, `<td class="rec-free">${mark}</td>`),
    ]),
  ].join('')}</tbody></table></div></custom-header>`;
}

/**
 * Single builder for the preview, DESCARGAR PDF and EDITAR PDF. It holds no document text:
 * everything printed comes from the template or from the resolution values.
 * `interactive` only adds the field markers used by the preview.
 */
export function buildRecognitionDocument({ template, draft, fields, people, technical, resolutive: system, officer, pot, interactive = false }) {
  const facts = documentFacts(draft);
  const printedBlocks = listBlocks(template, draft).filter(({ included }) => included)
    .map((entry) => ({ ...entry, parts: visibleParts(draft, blockParts(draft, entry.block), facts) }));
  // Who prepared and reviewed the act is only known after the tables have been calculated.
  // The note of the areas is printed inside their table when there is one.
  // Each signature line prints only when the reviewer is known and the person chose that line.
  // A template with `reviewedBy` prints the «Revisado» line with that typed field instead.
  const chosenLines = signatureLines(draft.signature);
  const resolutive = {
    ...system,
    parts: {
      ...system.parts,
      reviewerProjected: Boolean(technical?.reviewer) && chosenLines.includes('reviewerProjected'),
      reviewerReviewed: (Boolean(template.reviewedBy) || Boolean(technical?.reviewer)) && chosenLines.includes('reviewerReviewed'),
      areasNote: technical?.areas ? false : system.parts.areasNote || false,
    },
  };
  const context = {
    // A reference only points to a considerando that has content.
    blocks: printedBlocks.filter(({ parts }) => parts.length),
    values: {
      ...resolutive.values,
      'sistema.revisor': technical?.reviewer || '',
      pot: formatPot(pot),
      'curador.cargo': officer.job,
      'curador.nombre': officer.dir,
      'curador.tituloNombre': `${officer.titles} ${officer.dir}`,
      'curador.nombramiento': officer.call,
    },
  };
  const render = createRenderer(template, draft, fields, context, interactive);
  const { write, paragraph } = createDocumentWriter({ template, draft, fields, people, technical, system, resolutive, context, render, interactive });
  const visible = (parts) => visibleParts(draft, parts, facts);

  const considerandos = printedBlocks.map(({ parts, ordinal }) => {
    const scope = { ordinal };
    if (!parts.length) return paragraph({ style: 'p' }, render(template.blockLead, scope) + missingMark('Considerando sin contenido'), BLANK_LINE);
    return write(parts, { lead: template.blockLead, scope, endWithBlankLine: true }).html;
  });
  const branchArticles = system.branch === 'subdivision' ? template.subdivision : template.articles;
  const articles = branchArticles.filter((article) => !article.system || resolutive.parts[article.system]).map((article, index) => {
    const { html, rows } = write(visible(article.parts), { scope: { articulo: String(index + 1) } });
    return { html: article.keepTogether && rows <= MAX_UNBROKEN_ROWS ? `<div class="rec-together">${html}</div>` : html, rows };
  });
  // The signature never prints alone on a page: a short last article moves with it.
  const lastArticle = articles.at(-1);
  const signedArticle = lastArticle && lastArticle.rows <= MAX_UNBROKEN_ROWS ? articles.pop().html : '';
  const body = [
    write(template.opening).html,
    ...considerandos,
    write(template.resolutiveOpening).html,
    ...articles.map(({ html }) => html),
    `<div class="rec-together">${signedArticle}${write(template.closing).html}</div>`,
  ].join('');
  const header = renderHeader(template.header, draft, render);
  if (interactive) return `<style>${DOCUMENT_CSS}</style><div class="rec-doc">${header}${body}</div>`;
  // The title is inside the document because Jodit wraps loose head tags in an empty paragraph,
  // which would move the first page down.
  return `<style>html,body{margin:0;padding:0}${DOCUMENT_CSS}</style><div class="document rec-doc"><title>Resolución</title>${header}${body}</div>`;
}

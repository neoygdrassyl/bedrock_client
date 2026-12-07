import { escapeHtml } from './format';
import { findByVersion } from './eligibility';

/**
 * Technical tables with the layout of the approved Word. Every value comes from the
 * architectural report. A value the system leaves empty prints "-", as in the current
 * resolution. A cell the system does not have stays blank, and so does a result that is not
 * stored, because the current HTML would turn it into "NO CUMPLE".
 */
export const NO_TECHNICAL_TABLES = Object.freeze({ complete: false, hasAreas: false, hasDeterminants: false, otherVersion: false, reviewer: '', warnings: [], cells: {}, areas: null, review: null });

const BASE_COLUMNS = 3; // use, type and scale
const TOTAL_COLUMNS = 1; // label
const CALCULATED = ['discount', 'built', 'intervened', 'quantity', 'unitArea'];
const EMPTY = '-';
const CHECK_STATE = { 0: 'No cumple', 1: 'Cumple', 2: 'No aplica' };
const RESTRICTION_STATE = { 0: 'CON', 1: 'SIN' };
const NOT_APPLICABLE = '2';
// [check, name, norm, project, exception] positions of each setback in the s_34_te step.
const SETBACKS = [
  [6, 69, 26, 27, 62], [7, 70, 30, 31, 63], [8, 71, 34, 35, 64], [9, 72, 38, 39, 65], [11, 74, 46, 47, 66],
  [12, 75, 50, 51, null], [13, 76, 54, 55, null], [14, 77, 58, 59, null], [15, 78, 82, 79, null],
];
// Columns of the 3.4.4 parking grid, as in the Word.
const PARKING_COLUMNS = ['vehiculo', 'visitante', 'carga', 'moto', 'bici'];
// 3.5.2 stores six counts per floor: D2.20x4.50, D2.50x5.00, D3.30x5.00, load, motorcycles and
// bicycles. The three car sizes add up to the vehicle column.
const LOCATION_COLUMNS = ['vehiculo', 'vehiculo', 'vehiculo', 'carga', 'moto', 'bici'];
// 3.5.1 types of each column. As in the current resolution, the residents' parking is not printed.
const PARKING_TYPES = { 'P.P': 'vehiculo', Visitantes: 'visitante', Carga: 'carga', Motocicletas: 'moto', Bicicletas: 'bici' };

const clean = (value) => (value === undefined || value === null || value === 'undefined' ? '' : String(value).trim());
const cellText = (cell) => clean(cell && typeof cell === 'object' ? cell.text : cell);
const hasValue = (value) => Boolean(clean(value)) && !/^(?:-|no|(?:n\/?a\s*)+)$/i.test(clean(value));
const asRows = (value) => (Array.isArray(value) ? value : Object.values(value || {})).filter(Array.isArray);

/**
 * The backend adds a header for every tag of the report, but it only adds a value for the tags
 * that are not empty. The headers without a value are removed so that both lists match.
 */
function valuedHeaders(areas) {
  const tags = [...(areas.tagsH || []), ...(areas.tagsE || [])];
  return areas.dinmanicHeaders.map(cellText).filter((_, index) => index >= tags.length || Boolean(tags[index]));
}

function buildAreas(areas, text, add) {
  const headers = valuedHeaders(areas);
  const rank = (header) => {
    const position = text.areaOrder.indexOf(header);
    return position < 0 ? text.areaOrder.length : position;
  };
  const columns = headers.map((header, index) => ({ header, index })).sort((a, b) => rank(a.header) - rank(b.header) || a.index - b.index);

  const build = (cells, id, name, offset, kind = '') => {
    // With another number of values there is no safe way to know which column each one is.
    const aligned = cells.length === offset + headers.length + CALCULATED.length;
    const values = aligned ? cells.slice(offset).map(cellText) : [];
    const calculated = Object.fromEntries(CALCULATED.map((key, index) => [key, clean(values[headers.length + index])]));
    const net = Number(calculated.built) - Number(calculated.discount);
    const cell = (key, value, empty = aligned ? EMPTY : '') => add(`areas.${id}.${key}`, value, empty);
    return {
      use: cell('uso', name, EMPTY),
      type: cell('tipo', kind, EMPTY),
      columns: columns.map(({ header, index }) => ({
        label: text.areaLabels[header] || header,
        cell: cell(`col-${index}`, values[index]),
      })),
      built: cell('built', calculated.built),
      // Same formula as the net index of the architectural report: built area minus discounted area.
      index: cell('index', calculated.built && calculated.discount && Number.isFinite(net) ? net.toFixed(2) : '', ''),
      intervened: cell('intervened', calculated.intervened),
      discount: cell('discount', calculated.discount),
      quantity: cell('quantity', calculated.quantity),
      unitArea: cell('unitArea', calculated.unitArea),
    };
  };

  const rows = asRows(areas.table_use_rows).map((cells, index) => build(cells, `uso-${index}`, cellText(cells[0]), BASE_COLUMNS, cellText(cells[1])));
  if (rows.length > 1) {
    rows.push(build(Array.isArray(areas.table_total_rows) ? areas.table_total_rows : [], 'totales', text.totals, TOTAL_COLUMNS));
  }
  return rows;
}

function buildReview(response, text, add) {
  const areas = response._areas_table;
  const site = areas.table_3_3;
  const norms = areas.table_3_4;
  const siteValue = (index) => clean(site._VALUE_ARRAY?.[index]);
  const restriction = (index) => RESTRICTION_STATE[clean(site._CHECK_ARRAY?.[index])] || '';
  const value = (index) => {
    const stored = clean(norms._VALUE_ARRAY?.[index]);
    return stored === 'NO' ? '' : stored;
  };
  // A stored "NO" prints as an empty cell.
  const printed = (index) => [value(index), clean(norms._VALUE_ARRAY?.[index]) === 'NO' ? '' : EMPTY];
  const check = (index) => clean(norms._CHECK_ARRAY?.[index]);
  const applies = (index) => check(index) !== NOT_APPLICABLE;
  const exceptionName = (index) => (index === null ? '' : value(index));
  const state = (checkIndex, exceptionIndex) => {
    const exception = exceptionName(exceptionIndex);
    if (!exception) return CHECK_STATE[check(checkIndex)] || '';
    return /^Art\.\s*\d+/.exec(exception)?.[0] || norms.excs?.[exception] || exception;
  };
  const exceptions = (indexes) => [...new Set(indexes.filter(([checkIndex]) => applies(checkIndex)).map(([, index]) => exceptionName(index)).filter(Boolean))];
  const site33 = (key, source) => add(`predio.${key}`, source);
  // The system prints the scale in the area table, where housing is always "NA".
  const printedScale = asRows(areas.table_use_rows).map((cells) => cellText(cells[2])).find(Boolean);
  // As in the system, the name recorded for a restriction follows its label.
  const withName = (label, name) => (hasValue(name) ? `${label}: ${name}` : label);
  const restrictionName = siteValue(6);
  const restrictionNumber = /^(\d+)\./.exec(restrictionName)?.[1];

  const indexRows = [[1, text.occupancy, 6, 3, 4, 5, 'ocupacion'], [2, text.construction, 10, 7, 8, 9, 'construccion']]
    .filter(([checkIndex]) => applies(checkIndex))
    .map(([checkIndex, label, dataIndex, norm, project, exception, id]) => ({
      label,
      data: add(`indices.${id}.dato`, ...printed(dataIndex)),
      norm: add(`indices.${id}.norma`, ...printed(norm)),
      project: add(`indices.${id}.proyecto`, ...printed(project)),
      state: add(`indices.${id}.estado`, state(checkIndex, exception), ''),
    }));
  const volumeRow = (checkIndex, id, label, norm, project, exception, unit) => (applies(checkIndex) ? [{
    label,
    unit,
    norm: add(`volumen.${id}.norma`, ...printed(norm)),
    project: add(`volumen.${id}.proyecto`, ...printed(project)),
    state: add(`volumen.${id}.estado`, state(checkIndex, exception), ''),
  }] : []);
  const setbacks = SETBACKS.filter(([checkIndex]) => applies(checkIndex)).map(([checkIndex, name, norm, project, exception]) => ({
    name: add(`aislamientos.${checkIndex}.nombre`, value(name).replace('Aislamiento ', '')),
    norm: add(`aislamientos.${checkIndex}.norma`, ...printed(norm)),
    project: add(`aislamientos.${checkIndex}.proyecto`, ...printed(project)),
    state: add(`aislamientos.${checkIndex}.estado`, state(checkIndex, exception), ''),
  }));

  const road = areas.table_3_5 || {};
  const addresses = (road.headers || []).map(clean);
  return {
    file: site33('ficha', site._JSON_STEP?.ficha),
    sector: site33('sector', site._JSON_STEP?.sector),
    subsector: site33('subsector', site._JSON_STEP?.subsector),
    stratum: site33('estrato', response.f2?.estrato),
    zgu: site33('zgu', site._JSON_STEP?.zgu),
    zguValue: site33('zugm', site._JSON_STEP?.zugm),
    restrictionLabel: [text.restriction, restrictionNumber ? `${text.restrictionFile}${restrictionNumber}` : restrictionName].filter(Boolean).join(' '),
    riskLabel: withName(text.risk, siteValue(8)),
    utilityLabel: withName(text.utility, siteValue(7)),
    restriction: site33('restriccion', restriction(6)),
    risk: site33('amenaza', restriction(8)),
    utility: site33('utilidad', restriction(7)),
    heritage: site33('bic', siteValue(9) === 'No BIC' ? 'NO' : siteValue(9)),
    soilClass: site33('suelo', siteValue(0)),
    treatment: site33('tratamiento', siteValue(2)),
    activity: site33('actividad', siteValue(4)),
    unitUse: site33('unidad', siteValue(3)),
    scale: site33('escala', siteValue(5) || printedScale),
    indexRows,
    indexExceptions: exceptions([[1, 5], [2, 9]]),
    volumeRows: [
      ...volumeRow(0, 'tipologia', text.typology, 0, 1, 2),
      ...volumeRow(3, 'pisos', text.height, 11, 12, 13, text.floors),
      ...volumeRow(4, 'semisotano', text.semiBasement, 18, 19, null),
      ...volumeRow(5, 'sotanos', text.basement, 22, 23, null),
    ],
    volumeExceptions: exceptions([[0, 2], [3, 13]]),
    setbacks,
    setbackExceptions: exceptions(SETBACKS.map(([checkIndex, , , , exception]) => [checkIndex, exception])),
    road: addresses.length ? {
      addresses,
      rows: (road.perfiles || []).map((profile, row) => ({
        name: add(`perfil.${row}.nombre`, profile.name),
        values: addresses.map((_, index) => ({
          norm: add(`perfil.${row}.${index}.norma`, profile.norm?.[index]),
          project: add(`perfil.${row}.${index}.proyecto`, profile.project?.[index]),
        })),
      })),
    } : null,
    parking: buildParking(response.record_arc_35_locations || [], response.record_arc_35_parkings || [], text, add),
    communal: {
      // The system has no data for the communal equipment, so it prints "NA" until it is edited.
      area: add('equipamiento.m2', '', 'NA'),
      description: add('equipamiento.descripcion', '', 'NA'),
    },
  };
}

const count = (value) => {
  const number = Number.parseInt(clean(value), 10);
  return Number.isFinite(number) && number > 0 ? number : 0;
};
const emptyAmounts = () => Object.fromEntries(PARKING_COLUMNS.map((column) => [column, 0]));
const position = (entry) => (clean(entry.pos) && Number.isFinite(Number(entry.pos)) ? Number(entry.pos) : Infinity);

/** Amounts of every 3.5.1 column, skipping the rows without a project amount as before. */
function parkingTotals(records) {
  const amounts = emptyAmounts();
  records.forEach((entry) => {
    const amount = Number(entry.project);
    if (!(amount > 0)) return;
    Object.entries(PARKING_TYPES).filter(([name]) => clean(entry.type).includes(name)).forEach(([, column]) => { amounts[column] += amount; });
  });
  return amounts;
}

/**
 * Parking grid of 3.4.4: one row per floor of 3.5.2. The visitor parking only exists in 3.5.1,
 * which has no floor. With a single floor it goes in that row. With several floors their visitor
 * cells stay blank and a "Total" row carries the 3.5.1 visitor total next to the floor sums.
 * Without 3.5.2 floors the 3.5.1 totals fill a single "Total" row.
 */
function buildParking(locations, records, text, add) {
  const floors = locations
    .filter((entry) => entry && entry.active !== false && String(entry.active) !== '0')
    .map((entry) => {
      const amounts = emptyAmounts();
      String(entry.diensions ?? '').split(',').forEach((value, index) => {
        if (LOCATION_COLUMNS[index]) amounts[LOCATION_COLUMNS[index]] += count(value);
      });
      return { entry, name: clean(entry.floor), amounts };
    })
    .filter(({ name, amounts }) => name || PARKING_COLUMNS.some((column) => amounts[column] > 0))
    .map((floor, index) => ({ ...floor, index }))
    .sort((a, b) => position(a.entry) - position(b.entry) || a.index - b.index);
  const totals = parkingTotals(records);
  // A column in `blank` prints an empty cell. A missing amount prints the "-" of an empty value.
  const row = (id, name, amounts, blank = []) => ({
    name: add(`parqueo.${id}.nombre`, name),
    cells: PARKING_COLUMNS.map((column) => (blank.includes(column) ? add(`parqueo.${id}.${column}`, '', '') : add(`parqueo.${id}.${column}`, amounts[column]))),
  });

  if (floors.length === 1) return [row('piso-0', floors[0].name, { ...floors[0].amounts, visitante: totals.visitante })];
  if (floors.length > 1) {
    const sum = emptyAmounts();
    floors.forEach(({ amounts }) => PARKING_COLUMNS.forEach((column) => { sum[column] += amounts[column]; }));
    return [
      ...floors.map((floor, index) => row(`piso-${index}`, floor.name, floor.amounts, ['visitante'])),
      row('total', text.parkingTotal, { ...sum, visitante: totals.visitante }),
    ];
  }
  if (PARKING_COLUMNS.some((column) => totals[column] > 0)) return [row('total', text.parkingTotal, totals)];
  // The Word always prints the table, so an empty row keeps its place.
  return [row('0', '', {})];
}

/** Data of the system that has no place in the tables of the Word, or that is not reliable. */
function findWarnings(areas, hasDeterminants) {
  const warnings = [];
  const rows = asRows(areas.table_use_rows);
  const uses = [...new Set(rows.map((cells) => cellText(cells[0]).toLowerCase()).filter(Boolean))];
  const overlapping = uses.filter((use) => uses.some((other) => other !== use && use.includes(other)));
  if (overlapping.length) warnings.push(`Áreas: el nombre de un uso contiene el de otro (${overlapping.join(', ')}), y el sistema suma sus áreas en las columnas de ese uso. Verifíquelas.`);
  const expected = valuedHeaders(areas).length + BASE_COLUMNS + CALCULATED.length;
  if (rows.some((cells) => cells.length !== expected)) warnings.push('Áreas: los datos no coinciden con sus columnas. Las celdas dudosas se imprimen en blanco.');
  if (!hasDeterminants) return warnings;
  const site = areas.table_3_3;
  if (clean(site._VALUE_ARRAY?.[9]) === 'No BIC' && clean(site._CHECK_ARRAY?.[9]) === '0') warnings.push('Patrimonio: Inf. Arq dice «No BIC», pero lo marca con restricción. Verifíquelo.');
  const road = areas.table_3_5 || {};
  const roads = (road.headers || []).length;
  if ((road.perfiles || []).some((profile) => (profile.norm || []).length > roads || (profile.project || []).length > roads)) warnings.push('Perfil vial: hay valores sin una vía asociada que no se imprimen.');
  return warnings;
}

/** Returns NO_TECHNICAL_TABLES when the data is missing or belongs to another version. */
export function buildTechnicalModel(template, response, version) {
  const areas = response?._areas_table;
  const reviewer = clean(response?.curaduriaInfo?.law);
  const otherVersion = Boolean(response?.record_arc) && !findByVersion([response.record_arc], version);
  if (otherVersion || !response?.record_arc || !areas?.dinmanicHeaders) return { ...NO_TECHNICAL_TABLES, otherVersion, reviewer };
  const cells = {};
  const add = (id, value, empty = EMPTY) => {
    cells[id] = { id, value: clean(value) || empty };
    return id;
  };
  const areaRows = asRows(areas.table_use_rows).length ? buildAreas(areas, template.technical, add) : null;
  const hasDeterminants = String(areas.ALLOW_REVIEWS?.[0]) === '1' && Boolean(areas.table_3_3 && areas.table_3_4);
  const review = hasDeterminants ? buildReview(response, template.technical, add) : null;
  return { otherVersion: false, reviewer, warnings: findWarnings(areas, hasDeterminants), cells, areas: areaRows, review, hasAreas: Boolean(areaRows), hasDeterminants, complete: Boolean(areaRows) && hasDeterminants };
}

// ---------------------------------------------------------------- rendering

// Rows take the height of their text (9pt on an 11pt line, as in the Word), so no row sets a height.
const td = (html, { span = 1, rows = 1, className = '' } = {}) => `<td${span > 1 ? ` colspan="${span}"` : ''}${rows > 1 ? ` rowspan="${rows}"` : ''}${className ? ` class="${className}"` : ''}>${html}</td>`;
const tr = (...cells) => `<tr>${cells.join('')}</tr>`;
/** Column widths are proportions: the table is scaled to `total` millimetres. */
function grid(widths, rows, total, className = '') {
  const scale = total / widths.reduce((sum, width) => sum + width, 0);
  return `<table class="rec-grid ${className}" style="width:${total.toFixed(2)}mm"><colgroup>${widths.map((width) => `<col style="width:${(width * scale).toFixed(3)}mm">`).join('')}</colgroup><tbody>${rows.join('')}</tbody></table>`;
}
const repeat = (count, value) => Array.from({ length: count }, () => value);
const bold = (text) => `<b>${escapeHtml(text)}</b>`;

// Word widths in twips: use and type, then the area types share 4111, then built, discount,
// index, quantity and unit area. With another number of area types they share the same width.
const AREA = { use: 993, type: 708, types: 4111, after: [851, 850, 992], units: [851, 850] };
// The tables span the body text of section 3: the 188.1mm page body, less its 1.23mm padding on
// each side and the 6.36mm indent of the section text (.rec-tech in buildDocument).
const TECH_WIDTH = 179.28;
// Columns of the Word (tblGrid, twips): 4971 for 3.3, a 160 gap and 5075 for 3.4.
const LEFT = { width: (TECH_WIDTH * 4971) / 10206 };
const RIGHT = { width: (TECH_WIDTH * 5075) / 10206 };
// Design widths of the soil and road table, scaled to the left side when printed.
const SOIL = { width: 100, label: 30.35 };
const SETBACK_WIDTHS = [29.38, 20.91, 20.4, 14.06];
const PARKING_HEADERS = ['parkingVehicle', 'parkingVisitor', 'parkingLoad', 'parkingMotorcycle', 'parkingBicycle'];
// Label and the five parking columns, wide enough for the two long headers.
const PARKING_WIDTHS = [29.38, 12.5, 13.5, 10, 9.7, 9.67];
const COMMUNAL_WIDTHS = [40, 15, 29.75];

/**
 * 3.1 and 3.2 as in the Word: a title row, one header row and one row per use, all side by side.
 * The intervened area, the same for every use, goes in its own last row.
 */
function renderAreas(rows, text, print, note) {
  const columns = rows[0].columns.length ? rows[0].columns : [null];
  const widths = [AREA.use, AREA.type, ...repeat(columns.length, AREA.types / columns.length), ...AREA.after, ...AREA.units];
  const areaSpan = widths.length - AREA.units.length;
  const html = [
    tr(td(bold(text.areas), { span: areaSpan }), td(escapeHtml(text.units), { span: AREA.units.length })),
    // The Word prints these headers one point smaller than the rest of the table.
    tr(...[text.use, text.type, ...columns.map((column) => (column ? column.label : '')), ...['built', 'discount', 'index', 'quantity', 'unitArea'].map((key) => text[key])]
      .map((label) => td(escapeHtml(label), { className: 'rec-small' }))),
    ...rows.map((row) => tr(
      td(print(row.use)),
      td(print(row.type)),
      ...(row.columns.length ? row.columns : [null]).map((column) => td(column ? print(column.cell) : '')),
      ...['built', 'discount', 'index', 'quantity', 'unitArea'].map((key) => td(print(row[key]))),
    )),
    // With several uses the last row holds the totals.
    tr(td(escapeHtml(text.intervened), { span: 2 }), td(print(rows[rows.length - 1].intervened), { span: widths.length - 2, className: 'rec-left' })),
  ];
  if (note) html.push(tr(td(bold(note), { span: widths.length, className: 'rec-left' })));
  return grid(widths, html, TECH_WIDTH, 'rec-areas');
}

const exceptionRows = (exceptions, text, span) => exceptions.map((name) => tr(td(`${escapeHtml(text.exception)} ${escapeHtml(name)}`, { span, className: 'rec-left' })));
const blankRow = (text, span, className = 'rec-left') => tr(td(escapeHtml(text.blank), { span, className }));
// A blank row closes each band side and takes the height the other side needs, so both sides
// end together. On the taller side it collapses to nothing (tr.rec-fill in buildDocument).
const fillLast = (rows, span) => [...rows, `<tr class="rec-fill">${td('', { span, className: 'rec-fill' })}</tr>`];

function renderReview(review, text, print) {
  const head = (label, span) => tr(td(bold(label), { span }));
  const determinants = grid([30.39, 17.78, 4.99, 17.45, 29.39], fillLast([
    head(text.determinants, 5),
    tr(td(bold(text.norm), { span: 2 }), td('', { rows: 4 }), td(bold(text.socio), { span: 2 })),
    ...[['file', 'stratum'], ['sector', 'zgu'], ['subsector', 'zguValue']]
      .map(([left, right]) => tr(td(escapeHtml(text[left])), td(print(review[left])), td(escapeHtml(text[right])), td(print(review[right])))),
  ], 5), LEFT.width);
  const indexes = grid([34.71, 19.98, 17.53, 12.53], fillLast([
    head(text.buildability, 4),
    tr(td(bold(text.indexes)), td(escapeHtml(text.normM2)), td(escapeHtml(text.projectM2)), td(escapeHtml(text.state))),
    ...review.indexRows.map((row) => tr(td(`${escapeHtml(row.label)} ${print(row.data)}`, { className: 'rec-left' }), td(print(row.norm)), td(print(row.project)), td(print(row.state)))),
    ...(review.indexExceptions.length ? exceptionRows(review.indexExceptions, text, 4) : [blankRow(text, 4)]),
  ], 4), RIGHT.width);
  const restrictions = grid([67.47, 32.52], fillLast([
    head(text.restrictions, 2),
    ...[[review.restrictionLabel, 'restriction'], [review.riskLabel, 'risk'], [review.utilityLabel, 'utility'], [text.heritage, 'heritage']]
      .map(([label, key]) => tr(td(escapeHtml(label), { className: 'rec-left' }), td(print(review[key])))),
  ], 2), LEFT.width);
  const volume = grid([22.94, 11.77, 19.98, 17.53, 12.53], fillLast([
    tr(td(bold(text.volume), { span: 2 }), td(escapeHtml(text.normLabel)), td(escapeHtml(text.project)), td(escapeHtml(text.state))),
    ...review.volumeRows.map((row) => tr(
      ...(row.unit
        ? [td(escapeHtml(row.label)), td(escapeHtml(row.unit))]
        : [td(escapeHtml(row.label), { span: 2, className: 'rec-left' })]),
      td(print(row.norm)), td(print(row.project)), td(print(row.state)),
    )),
    ...exceptionRows(review.volumeExceptions, text, 5),
    blankRow(text, 5),
  ], 5), RIGHT.width);

  const road = review.road;
  const pairs = road ? road.addresses.length : 1;
  const resultWidth = pairs > 1 ? 20 : 32.47;
  const pairWidth = (SOIL.width - SOIL.label - resultWidth) / pairs;
  const soilSpan = pairs * 2 + 1;
  const soilWidths = [SOIL.label, ...repeat(pairs, [pairWidth * 0.4797, pairWidth * 0.5203]).flat(), resultWidth];
  const soil = grid(soilWidths, [
    tr(td(bold(text.soil), { span: soilSpan + 1, className: 'rec-left' })),
    ...['soilClass', 'treatment', 'activity', 'unitUse', 'scale']
      .map((key) => tr(td(escapeHtml(text[key]), { className: 'rec-left' }), td(print(review[key]), { span: soilSpan, className: 'rec-left' }))),
  ], LEFT.width);
  const roadTable = grid(soilWidths, fillLast([
    tr(td(bold(text.road), { span: soilSpan + 1, className: 'rec-left' })),
    ...(road ? [
      tr(td(escapeHtml(text.elements), { rows: 3, className: 'rec-left' }), td(escapeHtml(text.dimension), { span: soilSpan })),
      tr(...road.addresses.map((address) => td(bold(address), { span: pairs === 1 ? soilSpan : 2 })), pairs === 1 ? '' : td('')),
      tr(...road.addresses.map(() => td(escapeHtml(text.normLabel)) + td(escapeHtml(text.project))), td('', { rows: road.rows.length + 1 })),
      ...road.rows.map((row, index) => tr(
        td(print(row.name), { className: 'rec-left' }),
        ...row.values.map((pair) => td(print(pair.norm)) + td(print(pair.project))),
      )),
    ] : [blankRow(text, soilSpan + 1)]),
  ], soilSpan + 1), LEFT.width);
  const setbacks = grid(SETBACK_WIDTHS, [
    tr(td(bold(text.setbacks)), td(escapeHtml(text.normLabel)), td(escapeHtml(text.project)), td(escapeHtml(text.state))),
    ...review.setbacks.map((row) => tr(td(print(row.name), { className: 'rec-left' }), td(print(row.norm)), td(print(row.project)), td(print(row.state)))),
    ...exceptionRows(review.setbackExceptions, text, 4),
  ], RIGHT.width);
  const parking = grid(PARKING_WIDTHS, [
    tr(td(bold(text.parking), { className: 'rec-left' }), ...PARKING_HEADERS.map((key) => td(escapeHtml(text[key])))),
    ...review.parking.map((row) => tr(td(print(row.name), { className: 'rec-left' }), ...row.cells.map((cell) => td(print(cell))))),
  ], RIGHT.width);
  const communal = grid(COMMUNAL_WIDTHS, fillLast([
    tr(td(bold(text.communal), { className: 'rec-left' }), td(escapeHtml(text.communalArea)), td(escapeHtml(text.communalDescription))),
    tr(td(''), td(print(review.communal.area)), td(print(review.communal.description))),
  ], 3), RIGHT.width);
  // Both sides of a band end at the same height, as in the Word: the band stretches its sides
  // and the last table of each side grows from its last row (see the band CSS in buildDocument).
  const band = (left, right) => `<div class="rec-band"><div style="width:${LEFT.width}mm">${left}</div><div style="width:${RIGHT.width}mm">${right}</div></div>`;
  return `${band(determinants, indexes)}${band(restrictions, volume)}${band(soil + roadTable, setbacks + parking + communal)}`;
}

/** Every printed value is escaped here. */
export function renderTechnicalTables(template, technical, areasNote) {
  const print = (id) => escapeHtml(technical.cells[id].value);
  return [
    technical.areas ? renderAreas(technical.areas, template.technical, print, areasNote) : '',
    technical.review ? renderReview(technical.review, template.technical, print) : '',
  ].join('');
}

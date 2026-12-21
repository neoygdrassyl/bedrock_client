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
// Road elements are stored abbreviated in 3.6.1 (record_arc_36.table.jsx); the resolution prints them in full.
const ROAD_ELEMENTS = {
  'Sep. Central': 'Separador central',
  'Sep. Lateral': 'Separador lateral',
  Bahia: 'Bahía',
  'F.A': 'Franja de amoblamiento',
  'F.C': 'Franja de circulación',
  'F.R': 'Franja de retiro',
};
const fullRoadElement = (name) => ROAD_ELEMENTS[clean(name)] || name;
// "NA", "N/A" or "No aplica" print the same way.
const NOT_APPLICABLE_TEXT = /^(?:n\/?a|no\s+aplica)$/i;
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
        name: add(`perfil.${row}.nombre`, fullRoadElement(profile.name)),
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
  // The desisted and denied templates print no technical tables and have none of their texts; only the reviewer is used.
  if (!template.technical) return { ...NO_TECHNICAL_TABLES, reviewer };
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

// Rows take the height of their text, so no row sets a height. Every table spans the width of its
// column; column widths are proportions of that width.
const td = (html, { span = 1, rows = 1, className = '' } = {}) => `<td${span > 1 ? ` colspan="${span}"` : ''}${rows > 1 ? ` rowspan="${rows}"` : ''}${className ? ` class="${className}"` : ''}>${html}</td>`;
const tr = (...cells) => `<tr>${cells.join('')}</tr>`;
const styledRow = (className, ...cells) => `<tr class="${className}">${cells.join('')}</tr>`;
function grid(widths, rows, className = '') {
  const total = widths.reduce((sum, width) => sum + width, 0);
  return `<table class="rec-grid${className ? ` ${className}` : ''}"><colgroup>${widths.map((width) => `<col style="width:${((width * 100) / total).toFixed(3)}%">`).join('')}</colgroup><tbody>${rows.join('')}</tbody></table>`;
}
const bold = (text) => `<b>${escapeHtml(text)}</b>`;
// Grey title bar of a table, its column headers and the bold subtitles inside a table.
const titleRow = (label, span) => styledRow('rec-title', td(escapeHtml(label), { span }));
const headRow = (...labels) => styledRow('rec-colhead', ...labels.map((label) => td(escapeHtml(label))));
const subRow = (label, span) => styledRow('rec-sub', td(escapeHtml(label), { span }));
// A row label: left aligned and grey. Values stay centred.
const label = (html) => td(html, { className: 'rec-label' });
const exceptionRows = (exceptions, text, span) => exceptions.map((name) => tr(td(`${escapeHtml(text.exception)} ${escapeHtml(name)}`, { span, className: 'rec-left' })));
const emptyRow = (span) => tr(...Array.from({ length: span }, () => td(EMPTY)));

// The use column is a bit wider than the value columns.
const USE_WIDTH = 1.3;
const PARKING_HEADERS = ['parkingVehicle', 'parkingVisitor', 'parkingLoad', 'parkingMotorcycle', 'parkingBicycle'];

/**
 * 3.1: one row per use. With a single use the intervened area closes its row; with several uses it
 * only appears in the closing "Total" row, which carries the sums of every column.
 */
function renderAreas(rows, text, print, note) {
  const total = rows.length > 1 ? rows[rows.length - 1] : null;
  const uses = total ? rows.slice(0, -1) : rows;
  const columns = rows[0].columns.length ? rows[0].columns : [null];
  const keys = ['built', 'discount', 'index'];
  const span = 1 + columns.length + keys.length + 1;
  const values = (row) => [
    ...(row.columns.length ? row.columns : [null]).map((column) => td(column ? print(column.cell) : '')),
    ...keys.map((key) => td(print(row[key]))),
  ];
  const html = [
    titleRow(text.areas, span),
    headRow(text.use, ...columns.map((column) => (column ? column.label : '')), ...keys.map((key) => text[key]), text.intervened),
    ...uses.map((row) => tr(td(print(row.use)), ...values(row), td(total ? '' : `<b>${print(row.intervened)}</b>`))),
    ...(total ? [styledRow('rec-total', td(`<b>${print(total.use)}</b>`), ...values(total), td(`<b>${print(total.intervened)}</b>`))] : []),
    ...(note ? [tr(td(bold(note), { span, className: 'rec-left' }))] : []),
  ];
  return grid([USE_WIDTH, ...Array.from({ length: span - 1 }, () => 1)], html, 'rec-areas');
}

/** 3.2: a compact "Cantidad | Área" row for one use, or a row per use and a total for several. */
function renderUnits(rows, text, print) {
  if (rows.length === 1) {
    const [row] = rows;
    return grid([3, 2, 3, 2], [
      titleRow(text.units, 4),
      tr(label(escapeHtml(text.quantity)), td(print(row.quantity)), label(escapeHtml(text.unitArea)), td(print(row.unitArea))),
    ]);
  }
  const total = rows[rows.length - 1];
  return grid([4, 3, 3], [
    titleRow(text.units, 3),
    headRow(text.use, text.quantity, text.unitArea),
    ...rows.slice(0, -1).map((row) => tr(label(print(row.use)), td(print(row.quantity)), td(print(row.unitArea)))),
    styledRow('rec-total', td(`<b>${print(total.use)}</b>`, { className: 'rec-left' }), td(print(total.quantity)), td(print(total.unitArea))),
  ]);
}

/** 3.3: determinants, restrictions, soil and one road profile table per address. */
function renderSite(review, text, print) {
  const determinants = grid([3, 2, 3, 2], [
    titleRow(text.determinants, 4),
    styledRow('rec-sub', td(escapeHtml(text.norm), { span: 2 }), td(escapeHtml(text.socio), { span: 2 })),
    ...[['file', 'stratum'], ['sector', 'zgu'], ['subsector', 'zguValue']]
      .map(([left, right]) => tr(label(escapeHtml(text[left])), td(print(review[left])), label(escapeHtml(text[right])), td(print(review[right])))),
  ]);
  const restrictions = grid([3.3, 1], [
    titleRow(text.restrictions, 2),
    ...[[review.restrictionLabel, 'restriction'], [review.riskLabel, 'risk'], [review.utilityLabel, 'utility'], [text.heritage, 'heritage']]
      .map(([name, key]) => tr(label(escapeHtml(name)), td(print(review[key])))),
  ]);
  const soil = grid([1, 2], [
    titleRow(text.soil, 2),
    ...['soilClass', 'treatment', 'activity', 'unitUse', 'scale'].map((key) => tr(label(escapeHtml(text[key])), td(print(review[key])))),
  ]);
  const roadTable = (name, rows) => grid([1, 1, 1], [
    titleRow(`${text.road}${name ? `: ${name}` : ''} ${text.roadUnit}`, 3),
    headRow(text.element, text.normLabel, text.project),
    ...(rows.length ? rows : [emptyRow(3)]),
  ]);
  const { road } = review;
  // Several addresses print one table each, so every table keeps the same three columns.
  const roads = road
    ? road.addresses.map((address, index) => roadTable(address, road.rows.map((row) => tr(label(print(row.name)), td(print(row.values[index].norm)), td(print(row.values[index].project))))))
    : [roadTable('', [])];
  return [determinants, restrictions, soil, ...roads].join('');
}

/** 3.4: buildability and volume in one table with subtitles, then parking and communal equipment. */
function renderNorms(review, text, print, value) {
  // Index areas are printed in square metres, as the design shows.
  const area = (id) => (/^\d+(?:[.,]\d+)?$/.test(value(id)) ? `${print(id)} m²` : print(id));
  const section = (title, rows, exceptions) => [subRow(title, 4), ...(rows.length || exceptions.length ? rows : [emptyRow(4)]), ...exceptionRows(exceptions, text, 4)];
  const concept = (name, unit) => escapeHtml(unit ? `${name} (${unit})` : name);
  const buildability = grid([1.6, 1, 1, 1], [
    titleRow(text.buildability, 4),
    headRow(text.concept, text.normLabel, text.project, text.state),
    ...section(text.indexes, review.indexRows.map((row) => tr(label(`${escapeHtml(row.label)} ${print(row.data)}`), td(area(row.norm)), td(area(row.project)), td(print(row.state)))), review.indexExceptions),
    ...section(text.volume, review.volumeRows.map((row) => tr(label(concept(row.label, row.unit)), td(print(row.norm)), td(print(row.project)), td(print(row.state)))), review.volumeExceptions),
    ...section(text.setbacks, review.setbacks.map((row) => tr(label(print(row.name)), td(print(row.norm)), td(print(row.project)), td(print(row.state)))), review.setbackExceptions),
  ]);
  // Motocicleta, Bicicleta, Vehículo and Visitante are the longest headers, so their columns are wider.
  const parking = grid([1, 1.3, 1.3, 1, 1.45, 1.35], [
    titleRow(text.parking, 6),
    headRow(text.level, ...PARKING_HEADERS.map((key) => text[key])),
    ...review.parking.map((row) => tr(label(print(row.name)), ...row.cells.map((cell) => td(print(cell))))),
  ]);
  const communal = grid([1, 2], [
    titleRow(text.communal, 2),
    headRow(text.communalArea, text.communalDescription),
    tr(td(print(review.communal.area)), td(print(review.communal.description))),
  ]);
  return [buildability, parking, communal].join('');
}


/**
 * 3.1 spans the width. Below it, two columns: 3.3 on the left, 3.2 and 3.4 on the right. Both
 * start and end at the same height; the gap of the shorter one is marked as a blank space.
 * Every printed value is escaped.
 */
export function renderTechnicalTables(template, technical, areasNote) {
  const text = template.technical;
  const print = (id) => {
    const { value } = technical.cells[id];
    return escapeHtml(NOT_APPLICABLE_TEXT.test(clean(value)) ? template.technical.notApplicable : value);
  };
  const value = (id) => technical.cells[id].value;
  const { areas, review } = technical;
  const left = review ? renderSite(review, text, print) : '';
  const right = (areas ? renderUnits(areas, text, print) : '') + (review ? renderNorms(review, text, print, value) : '');
  // Both columns end at the same height: the shorter one shows a box in the gap. CSS hides it
  // in the taller column, where the gap is zero.
  const blank = `<div class="rec-blank"><div>${escapeHtml(text.blankSpace)}</div></div>`;
  return [
    areas ? renderAreas(areas, text, print, areasNote) : '',
    left || right ? `<div class="rec-cols"><div>${left}${blank}</div><div>${right}${blank}</div></div>` : '',
  ].join('');
}

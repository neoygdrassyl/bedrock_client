import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATE, getTemplate } from '@/features/expediente/expeditions/reconocimiento/templates';
import { buildTechnicalModel, renderTechnicalTables } from '@/features/expediente/expeditions/reconocimiento/technicalTables';
import { DOCUMENT_CSS } from '@/features/expediente/expeditions/reconocimiento/buildDocument';

const template = getTemplate(DEFAULT_TEMPLATE.id, DEFAULT_TEMPLATE.version);
const COLUMNS = ['vehiculo', 'visitante', 'carga', 'moto', 'bici'];

/** Smallest gen_doc_res answer that prints the 3.3 and 3.4 tables. */
function response({ locations, parkings = [], areas = {} } = {}) {
  return {
    record_arc: { version: 1 },
    _areas_table: {
      dinmanicHeaders: [],
      ...areas,
      ALLOW_REVIEWS: ['1'],
      table_3_3: { _VALUE_ARRAY: [], _CHECK_ARRAY: [], _JSON_STEP: {} },
      table_3_4: { _VALUE_ARRAY: [], _CHECK_ARRAY: [] },
    },
    ...(locations ? { record_arc_35_locations: locations } : {}),
    record_arc_35_parkings: parkings,
  };
}

const model = (data) => buildTechnicalModel(template, response(data), 1);
// Printed values of the parking grid, one array per row: [name, ...COLUMNS].
const grid = (technical) => technical.review.parking.map((row) => [row.name, ...row.cells].map((id) => technical.cells[id].value));
const parking = (type, project) => ({ use: 'Vivienda', name: 'x', type, norm: 1, project });

describe('3.4.4 parking grid', () => {
  it('adds the three car sizes of a 3.5.2 floor and keeps load, motorcycles and bicycles apart', () => {
    const technical = model({ locations: [{ floor: 'Piso 1', diensions: '1,2,3,4,5,6', active: true }] });
    expect(grid(technical)).toEqual([['Piso 1', '6', '0', '4', '5', '6']]);
  });

  it('puts the 3.5.1 visitors in the only floor', () => {
    const technical = model({
      locations: [{ floor: 'Piso 1', diensions: '0,6,0,0,1,0', active: 1 }],
      parkings: [parking('Visitantes (V)', 2), parking('Residentes (R)', 9), parking('P.P - V', 4)],
    });
    expect(grid(technical)).toEqual([['Piso 1', '6', '2', '0', '1', '0']]);
  });

  it('leaves the visitors blank per floor and adds a total row with several floors', () => {
    const technical = model({
      locations: [
        { floor: 'Sótano', diensions: '1,19,0,0,0,3', pos: 2 },
        { floor: 'Piso 1', diensions: '0,2,x,1,30', pos: 1 },
        { floor: 'Piso 2', diensions: '0,0,0,0,0,0', active: false },
        { floor: null, diensions: '0,0,0,0,0,0' },
      ],
      parkings: [parking('Visitantes (V)', 25), parking('Zonal (V)', 3)],
    });
    expect(grid(technical)).toEqual([
      ['Piso 1', '2', '', '1', '30', '0'],
      ['Sótano', '20', '', '0', '0', '3'],
      ['Total', '22', '25', '1', '30', '3'],
    ]);
    expect(Object.keys(technical.cells)).toEqual(expect.arrayContaining(COLUMNS.map((column) => `parqueo.total.${column}`)));
  });

  it('falls back to the 3.5.1 totals without 3.5.2 floors', () => {
    const technical = model({
      parkings: [parking('P.P - V', 4), parking('P.P - V (Uso 30)', 2), parking('Visitantes (V)', 1), parking('Carga', 0), parking('Motocicletas (M)', 3), parking('Bicicletas (B)', 'x')],
    });
    expect(grid(technical)).toEqual([['Total', '6', '1', '0', '3', '0']]);
  });

  it('still prints one empty row without any parking data', () => {
    expect(grid(model())).toEqual([['-', '-', '-', '-', '-', '-']]);
  });
});

describe('printed 3.4 tables', () => {
  const html = (technical) => renderTechnicalTables(template, technical, '');
  const flat = (printed) => printed.replace(/(?:<[^>]+>)+/g, '|');

  it('prints the parking header and the editable communal equipment cells', () => {
    const technical = model({ locations: [{ floor: 'Piso 1', diensions: '0,1,0,0,0,0' }] });
    expect(technical.cells['equipamiento.m2'].value).toBe('NA');
    expect(technical.cells['equipamiento.descripcion'].value).toBe('NA');
    const text = flat(html(technical));
    expect(text).toContain('|3.4.4 Parqueaderos|Nivel|Vehículo|Visitante|Carga|Motocicleta|Bicicleta|Piso 1|1|0|0|0|0|');
    expect(text).toContain('|3.4.5 Equipamiento comunal|m²|Descripción|NO APLICA|NO APLICA|');
  });

  it('prints 3.4 as one table with its subtitles and no blank filler rows', () => {
    const printed = html(model());
    const buildability = printed.split('<table').find((table) => table.includes('3.4 Edificabilidad'));
    expect(flat(buildability)).toMatch(/\|3\.4 Edificabilidad y volumetría\|Concepto\|Norma\|Proyecto\|Estado\|3\.4\.1 Índices\|.*\|3\.4\.2 Volumen\|.*\|3\.4\.3 Aislamientos\|/);
    expect(printed).not.toContain('rec-fill');
    expect(printed).not.toContain('rec-band');
    expect(printed).not.toContain('Espacio en Blanco');
  });

  it('stacks 3.3 on the left and 3.4 on the right, each column independent', () => {
    const printed = html(model());
    const [left, right] = printed.split('<div class="rec-cols"><div>')[1].split('</div><div>');
    expect(left).toContain('3.3 Determinantes del predio');
    expect(left).toContain('3.3.5 Perfil vial (m)');
    expect(right).toContain('3.4 Edificabilidad y volumetría');
    expect(right).not.toContain('3.3 Determinantes');
    expect(DOCUMENT_CSS).toContain('.rec-doc .rec-cols{display:flex');
  });

  it('ends both columns at the same height and marks the gap as a blank space', () => {
    const printed = html(model());
    const columns = printed.split('<div class="rec-cols">')[1];
    expect(columns.match(/<div class="rec-blank"><div>ESPACIO EN BLANCO<\/div><\/div>/g)).toHaveLength(2);
    expect(DOCUMENT_CSS).toContain('align-items:stretch');
    expect(DOCUMENT_CSS).toMatch(/\.rec-doc \.rec-blank\{flex:1 1 0;/);
    expect(DOCUMENT_CSS).toMatch(/@container \(max-height:4mm\)\{\.rec-doc \.rec-blank>div\{display:none\}\}/);
  });

  it('prints one road profile table per address', () => {
    const technical = model({ areas: { table_3_5: { headers: ['Calle 38', 'Carrera 7'], perfiles: [{ name: 'Calzada', norm: ['6.00', '7.00'], project: ['6.00', '7.50'] }] } } });
    const text = flat(html(technical));
    expect(text).toContain('|3.3.5 Perfil vial: Calle 38 (m)|Elemento|Norma|Proyecto|Calzada|6.00|6.00|');
    expect(text).toContain('|3.3.5 Perfil vial: Carrera 7 (m)|Elemento|Norma|Proyecto|Calzada|7.00|7.50|');
  });
});

describe('printed wording', () => {
  const flat = (technical) => renderTechnicalTables(template, technical, '').replace(/(?:<[^>]+>)+/g, '|');

  it('prints road elements in full and every not-applicable value as NO APLICA', () => {
    const technical = model({ areas: { table_3_5: { headers: ['Calle 38'], perfiles: [{ name: 'F.C', norm: ['2.00'], project: ['N/A'] }, { name: 'Sep. Central', norm: ['1.00'], project: ['no aplica'] }] } } });
    const text = flat(technical);
    expect(text).toContain('|Franja de circulación|2.00|NO APLICA|');
    expect(text).toContain('|Separador central|1.00|NO APLICA|');
    expect(text).not.toMatch(/\|(?:NA|F\.C|Moto|Bici)\|/);
  });

  it('prints the labels without abbreviations and in black', () => {
    const text = flat(model());
    expect(text).toContain('Número ZGU');
    expect(text).toContain('Valor m² ZGU');
    expect(text).toContain('Certificado de libertad y tradición');
    expect(text).toContain('Altura máxima habitable');
    expect(DOCUMENT_CSS).not.toContain('#696969');
  });
});

describe('3.1 and 3.2 areas', () => {
  // Values of the 24-0236 Word: use, type, scale, four area types, then discount, built,
  // intervened, quantity and unit area.
  const areas = {
    dinmanicHeaders: ['Modificada', 'Reconocida', 'Reforzada', 'Dem. Parcial'],
    table_use_rows: [['Industria', 'Local A', 'NA', '103.47', '205.64', '175.64', '30.00', '0.00', '175.64', '514.75', '1', '175.64']],
  };
  const tableRows = (printed, index) => printed.split('</table>')[index].split('<tr').slice(1)
    .map((row) => row.replace(/^[^>]*>/, '').replace(/(?:<[^>]+>)+/g, '|').replace(/^\||\|$/g, ''));

  it('prints one row per use without the type column, closed by the intervened area', () => {
    const technical = model({ areas });
    expect(tableRows(renderTechnicalTables(template, technical, ''), 0)).toEqual([
      '3.1 Área total intervenida (m²)',
      'Uso principal|Área reconocida|Área demolida parcial|Área modificada|Área reforzada|Área construida|Área a descontar|Índice de construcción|Área intervenida',
      'Industria|205.64|30.00|103.47|175.64|175.64|0.00|175.64|514.75',
    ]);
    // The type is still read, so an edited saved value keeps its cell.
    expect(technical.cells['areas.uso-0.tipo'].value).toBe('Local A');
  });

  it('moves the intervened area to a total row with several uses', () => {
    const technical = model({
      areas: {
        dinmanicHeaders: ['Obra Nueva'],
        table_use_rows: [['Vivienda', 'A', 'NA', '100', '10', '100', '300', '3', '0'], ['Comercio', 'B', 'NA', '50', '5', '50', '300', '1', '50']],
        table_total_rows: ['Total', '150', '15', '150', '300', '4', '50'],
      },
    });
    const printed = renderTechnicalTables(template, technical, '');
    expect(tableRows(printed, 0).slice(2)).toEqual([
      'Vivienda|100|100|10|90.00',
      'Comercio|50|50|5|45.00',
      'Total|150|150|15|135.00|300',
    ]);
    expect(printed).toContain('<td><b>300</b></td>');
  });

  it('prints 3.2 apart, at the top of the right column', () => {
    const printed = renderTechnicalTables(template, model({ areas }), '');
    const right = printed.split('<div class="rec-cols"><div>')[1].split('</div><div>')[1];
    expect(right.indexOf('3.2 Nuevas unidades privadas')).toBeLessThan(right.indexOf('3.4 Edificabilidad'));
    expect(tableRows(right, 0)).toEqual(['3.2 Nuevas unidades privadas', 'Cantidad|1|Área m²|175.64']);
  });
});

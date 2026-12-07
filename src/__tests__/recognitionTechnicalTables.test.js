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

  it('prints the parking header and the editable communal equipment cells', () => {
    const technical = model({ locations: [{ floor: 'Piso 1', diensions: '0,1,0,0,0,0' }] });
    expect(technical.cells['equipamiento.m2'].value).toBe('NA');
    expect(technical.cells['equipamiento.descripcion'].value).toBe('NA');
    const text = html(technical).replace(/(?:<[^>]+>)+/g, '|');
    expect(text).toContain('|3.4.4 Parqueaderos|Vehículo|Visitante|Carga|Moto|Bici|Piso 1|1|0|0|0|0|');
    expect(text).toContain('|3.4.5 Equipamiento comunal|m2|Descripción|NA|NA|');
  });

  it('stretches the last row of each band side instead of a fixed blank filler', () => {
    const printed = html(model());
    expect(printed).not.toContain('height:41.9mm');
    // One blank closing row per band side; the data rows keep their own heights.
    expect(printed.match(/<tr class="rec-fill"><td( colspan="\d+")? class="rec-fill"><\/td><\/tr>/g)).toHaveLength(6);
    expect(DOCUMENT_CSS).toContain('.rec-band{display:flex;width:100%;margin-top:1.5mm;justify-content:space-between;align-items:stretch');
  });
});

describe('3.1 and 3.2 areas', () => {
  // Values of the 24-0236 Word: use, type, scale, four area types, then discount, built,
  // intervened, quantity and unit area.
  const areas = {
    dinmanicHeaders: ['Modificada', 'Reconocida', 'Reforzada', 'Dem. Parcial'],
    table_use_rows: [['Industria', 'Local A', 'NA', '103.47', '205.64', '175.64', '30.00', '0.00', '175.64', '514.75', '1', '175.64']],
  };

  it('prints one header row and one row per use with the type, as in the Word', () => {
    const technical = model({ areas });
    const rows = renderTechnicalTables(template, technical, '').split('</table>')[0].split('<tr>').slice(1)
      .map((row) => row.replace(/(?:<[^>]+>)+/g, '|').replace(/^\||\|$/g, ''));
    expect(rows).toEqual([
      '3.1 Área total intervenida m2|3.2 Número de nuevas unidades privadas',
      'Uso Principal|Tipo|Área Reconocida|Área Demolida Parcial|Área Modificada|Área Reforzada|Área Construida|Área Descontar|Índice de construcción|Cantidad|Área m2',
      'Industria|Local A|205.64|30.00|103.47|175.64|175.64|0.00|175.64|1|175.64',
      'Área intervenida|514.75',
    ]);
    expect(technical.cells['areas.uso-0.tipo'].value).toBe('Local A');
    expect(technical.warnings.join(' ')).not.toContain('tipo');
  });

  it('keeps 3.3.4 and 3.3.5 and the right column tables as separate boxes', () => {
    const printed = renderTechnicalTables(template, model({ areas }), '');
    const band = printed.split('<div class="rec-band">')[3];
    const [left, right] = band.split('</div><div');
    expect(left.match(/<table/g)).toHaveLength(2);
    expect(right.match(/<table/g)).toHaveLength(3);
    expect(printed).not.toContain('rec-stack');
  });
});

/**
 * RENDER TESTS — fun_n_1, fun_n_2, fun_n_3, fun_n_4
 *
 * Regression render tests: verify each component mounts without crashing.
 * Services, heavy sub-components, and external libs are all stubbed out.
 */

import React from 'react';
import { render, act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// ─── External mocks (react-i18next, swal, rsuite, react-modal, vars, etc.) ──
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => (opts && opts.returnObjects ? {} : key),
    i18n: { changeLanguage: vi.fn() },
  }),
  withTranslation: () => (Component) => (props) =>
    React.createElement(Component, { ...props, t: (k) => k }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn(() => Promise.resolve({ isConfirmed: true })),
    close: vi.fn(),
  },
}));

vi.mock('../shared/api/http-common', () => ({
  __esModule: true,
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
    post: vi.fn(() => Promise.resolve({ data: [] })),
    put: vi.fn(() => Promise.resolve({ data: [] })),
    delete: vi.fn(() => Promise.resolve({ data: [] })),
  },
}));

vi.mock('../shared/config/jsons/vars', () => ({
  infoCud: { name: 'Test', city: 'test', nit: '0', email: 'test@test.com' },
  nomens: 'CUB1',
}));

// ─── Service mocks ───────────────────────────────────────────────────────────

vi.mock('../features/expediente/api/fun.service', () => ({
  __esModule: true,
  default: {
    get: vi.fn(() => Promise.resolve({ data: {} })),
    getIdentificationChangeLog: vi.fn(() => Promise.resolve({ data: [] })),
    getIdentificationReceiptStatus: vi.fn(() => Promise.resolve({ data: { status: 'SIN DEFINIR' } })),
    getPropertyChangeLog: vi.fn(() => Promise.resolve({ data: { entries: [], receiptStatus: 'SIN DEFINIR' } })),
    getTraditionalBoundaryChangeLog: vi.fn(() => Promise.resolve({ data: [] })),
    create_fun1: vi.fn(() => Promise.resolve({ data: 'OK' })),
    update_1: vi.fn(() => Promise.resolve({ data: 'OK' })),
    create_fun2: vi.fn(() => Promise.resolve({ data: 'OK' })),
    update_2: vi.fn(() => Promise.resolve({ data: 'OK' })),
    create_fun3: vi.fn(() => Promise.resolve({ data: 'OK' })),
    update_3: vi.fn(() => Promise.resolve({ data: 'OK' })),
    delete_3: vi.fn(() => Promise.resolve({ data: 'OK' })),
    create_fun4: vi.fn(() => Promise.resolve({ data: 'OK' })),
    create_fun4Technical: vi.fn(() => Promise.resolve({ data: 'OK' })),
    update_fun4TechnicalBatch: vi.fn(() => Promise.resolve({ data: { boundaries: [] } })),
    delete_4: vi.fn(() => Promise.resolve({ data: 'OK' })),
    delete_4Technical: vi.fn(() => Promise.resolve({ data: 'OK' })),
  },
}));

// ─── UI component mocks ──────────────────────────────────────────────────────

vi.mock('../shared/components/legacy-ui', () => ({
  MDBBtn: ({ children, onClick, className }) =>
    React.createElement('button', { onClick, className }, children),
  MDBTooltip: ({ children }) => React.createElement('span', null, children),
}));

vi.mock('@/shared/components/data-table-bridge', () => ({
  __esModule: true,
  default: ({ data, columns, noDataComponent }) => React.createElement(
    'div',
    { 'data-testid': 'datatable-stub' },
    React.createElement(
      'div',
      null,
      React.createElement('div', null, columns.map(column => React.createElement('span', { key: column.name }, column.name)),
    ),
    ),
    React.createElement(
      'div',
      null,
      data.length
        ? data.map(row => React.createElement(
          'div',
          { key: row.rowKey ?? row.id },
          columns.map(column => React.createElement('span', { key: column.name }, column.cell ? column.cell(row) : column.selector(row))),
        ))
        : React.createElement('div', null, noDataComponent),
    ),
  ),
}));

vi.mock('../shared/components/vizualizer.component', () => ({
  __esModule: true,
  default: () => React.createElement('div', { 'data-testid': 'vizualizer-stub' }),
}));

vi.mock('../shared/config/customClasses/typeParse', () => ({
  dateParser: (v) => v ?? '',
  dateParser_timePassed: (v) => v ?? '',
  dateParser_yearsPassed: (v) => v ?? '',
  dateParser_finalDate: (v) => v ?? '',
  dateParser_dateDiff: () => 0,
}));

// ─── Imports under test ──────────────────────────────────────────────────────

import FUNN1 from '../features/expediente/fun/fun_forms/fun_n_1';
import FUNN2 from '../features/expediente/fun/fun_forms/fun_n_2';
import FUNN3 from '../features/expediente/fun/fun_forms/fun_n_3';
import FUNN4 from '../features/expediente/fun/fun_forms/fun_n_4';
import FUNService from '../features/expediente/api/fun.service';

// ─── Minimal props shared by all fun_n_* components ─────────────────────────

const swaMsg = {
  title_wait: 'Espere...',
  text_wait: 'Procesando...',
  generic_eror_title: 'Error',
  generic_error_text: 'Error genérico',
  text_btn: 'OK',
  publish_success_title: 'Éxito',
  publish_success_text: 'Operación exitosa',
  text_footer: 'Footer',
};

const minimalCurrentItem = {
  id: 1,
  model: 2022,
  version: 1,
  fun_1s: [],
  fun_2: null,
  fun_3s: [],
  fun_4s: [],
  fun_6s: [],
  fun_51s: [],
  fun_52s: [],
  fun_53s: [],
  fun_clocks: [],
};

const baseProps = {
  translation: {},
  swaMsg,
  globals: { id: '1' },
  currentItem: minimalCurrentItem,
  currentVersion: 1,
  requestUpdate: vi.fn(),
};

const TECHNICAL_BOUNDARY = {
  id: 2,
  lindero: 'NORTE',
  puntoInicialEtiqueta: 'P01',
  puntoInicialX: '100.25',
  puntoInicialY: '200.50',
  puntoFinalEtiqueta: 'P02',
  puntoFinalX: '101.25',
  puntoFinalY: '201.50',
  distancia: '1.414',
  colindante: 'Predio técnico',
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('FunForms — Render (fun_n_1 through fun_n_4)', () => {
  beforeAll(() => {
    window.user = { roleId: 1, name: 'Admin Test', id: 1 };
  });

  afterAll(() => {
    delete window.user;
  });

  test('fun_n_1 renders without crashing', async () => {
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN1 {...baseProps} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
    expect(container.querySelector('fieldset')).toBeTruthy();
  }, 60000);

  test('fun_n_1 renders with currentItem that has fun_1s data', async () => {
    const props = {
      ...baseProps,
      currentItem: {
        ...minimalCurrentItem,
        fun_1s: [{ id: 10, tipo: 'AD', tramite: 'A', m_urb: 'A', m_sub: '', m_lic: 'A', usos: 'A', area: 'A', vivienda: 'A', cultural: 'A', regla_1: 'A', regla_2: 'A' }],
      },
    };
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN1 {...props} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
  }, 60000);

  test('fun_n_2 renders without crashing', async () => {
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN2 {...baseProps} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
    expect(container.querySelector('fieldset')).toBeTruthy();
  }, 60000);

  test('fun_n_2 renders with currentItem that has fun_2 data', async () => {
    const props = {
      ...baseProps,
      currentItem: {
        ...minimalCurrentItem,
        fun_2: {
          id: 20,
          direccion: 'Calle 1',
          direccion_ant: '',
          matricula: '001-001',
          catastral: '001-01-0001-0001-001',
          catastral_2: '',
          suelo: 'A',
          lote_pla: 'A',
          barrio: 'Centro',
          vereda: '',
          comuna: '1',
          sector: '',
          corregimiento: '',
          lote: '1',
          estrato: 3,
          manzana: '5',
        },
      },
    };
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN2 {...props} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
  }, 60000);

  test('fun_n_2 muestra el responsable de la solicitud en la bitácora de Predio', async () => {
    FUNService.getPropertyChangeLog.mockResolvedValueOnce({
      data: {
        entries: [{
          id: 21,
          targetId: '2.1 Dirección actual',
          responsibleName: 'Usuario que guardó el cambio',
          category: 'MODIFICACION',
        }],
        receiptStatus: 'SIN DEFINIR',
      },
    });
    const props = {
      ...baseProps,
      currentItem: {
        ...minimalCurrentItem,
        fun_2: { id: 20, direccion: 'Calle 1' },
        fun_53s: [{ version: 1, name: 'María', surname: 'Pérez' }],
      },
    };

    await act(async () => {
      render(<MemoryRouter><FUNN2 {...props} /></MemoryRouter>);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'MOSTRAR BITÁCORA (1)' }));

    expect(await screen.findByText('María Pérez')).toBeInTheDocument();
    expect(screen.queryByText('Usuario que guardó el cambio')).not.toBeInTheDocument();
  }, 60000);

  test('fun_n_2 muestra la comparación R/A de la información del predio', async () => {
    const props = {
      ...baseProps,
      currentItem: {
        ...minimalCurrentItem,
        fun_2: {
          id: 20,
          direccion: 'Calle 2 # 3-4',
          direccion_ant: 'Calle 1 # 2-3',
          matricula: '300-12345',
          matricula_anterior: '300-12344',
          catastral: '68001010100010001',
          catastral_2: '680010101000100010000000000001',
          anex2: {
            informacion_predio: {
              radicacion: {
                values: {
                  direccion_ant: 'Calle 1 # 2-3',
                  direccion: 'Calle 2 # 3-4',
                  matricula_anterior: '300-12344',
                  matricula: '300-12345',
                  catastral: '68001010100010001',
                  catastral_2: '680010101000100010000000000001',
                },
              },
              actualizar: { values: {} },
            },
          },
        },
      },
    };

    await act(async () => {
      render(<MemoryRouter><FUNN2 {...props} /></MemoryRouter>);
    });

    const comparisonTable = screen.getByRole('table', { name: 'Comparación de información del predio' });
    expect(comparisonTable).toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(1);
    screen.getAllByText('R').forEach(header => expect(header).not.toHaveClass('[writing-mode:vertical-rl]'));
    const valueInput = screen.getByLabelText('Valor de Dirección actual');
    const radicacion = screen.getByLabelText('Estado de Radicación de Dirección actual');
    const actualizar = screen.getByLabelText('Estado de Actualizar de Dirección actual');
    expect(valueInput).toHaveValue('Calle 2 # 3-4');
    expect(radicacion).toBeChecked();
    expect(actualizar).not.toBeChecked();
    fireEvent.change(valueInput, { target: { value: 'Carrera 10 # 20-30' } });
    expect(actualizar).toBeChecked();
  }, 60000);

  test('fun_n_2 habilita R y bloquea A en la primera radicación', async () => {
    await act(async () => {
      render(<MemoryRouter><FUNN2 {...baseProps} /></MemoryRouter>);
    });

    expect(screen.getByLabelText('Valor de Dirección actual')).toBeEnabled();
    expect(screen.getByLabelText('Estado de Radicación de Dirección actual')).toBeChecked();
    expect(screen.getByLabelText('Estado de Actualizar de Dirección actual')).not.toBeChecked();
  }, 60000);

  test('fun_n_2 informa metadatos comparativos malformados', async () => {
    await act(async () => {
      render(<MemoryRouter><FUNN2 {...baseProps} currentItem={{
        ...minimalCurrentItem,
        fun_2: { id: 20, direccion: 'Calle 1', anex2: '{' },
      }} /></MemoryRouter>);
    });

    expect(screen.getByRole('alert')).toHaveTextContent('No fue posible cargar la comparación de Radicación.');
  }, 60000);

  test('fun_n_3 renders without crashing', async () => {
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN3 {...baseProps} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
    expect(container.querySelector('fieldset')).toBeTruthy();
  }, 60000);

  test('fun_n_3 renders with neighbour data', async () => {
    const props = {
      ...baseProps,
      currentItem: {
        ...minimalCurrentItem,
        fun_3s: [
          { id: 1, direccion_1: 'Calle Norte 1', direccion_2: 'Ap 101', part: 'SI', part_id: 'CUB1-2024-0001', state: 1, alerted: '2024-01-15', alters_info: '', id_6: null, id_cub: '', extra: false },
        ],
      },
    };
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN3 {...props} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
  }, 60000);

  test('fun_n_4 renders without crashing', async () => {
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN4 {...baseProps} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
    expect(container.querySelector('fieldset')).toBeTruthy();
  }, 60000);

  test('fun_n_4 renders with lindero data', async () => {
    const props = {
      ...baseProps,
      currentItem: {
        ...minimalCurrentItem,
        fun_4s: [
          { id: 1, coord: 'NORTE', longitud: '10.5', colinda: 'Calle 1' },
          { id: 2, coord: 'SUR', longitud: '10.5', colinda: 'Carrera 2' },
        ],
      },
    };
    let container;
    await act(async () => {
      ({ container } = render(
        <MemoryRouter>
          <FUNN4 {...props} />
        </MemoryRouter>
      ));
    });
    expect(container).toBeTruthy();
  }, 60000);

  test('fun_n_4 mantiene la tabla solo con linderos tradicionales y deja el formulario técnico después', async () => {
    await act(async () => {
      render(<MemoryRouter><FUNN4 {...baseProps} currentItem={{
        ...minimalCurrentItem,
        fun_4s: [{ id: 1, coord: 'TRADICIONAL VISIBLE', longitud: '10', colinda: 'Predio tradicional' }],
        fun_4_technicals: [{ id: 2, coord: 'TÉCNICO NO VISIBLE', longitud: '20', colinda: 'Predio técnico' }],
      }} /></MemoryRouter>);
    });

    const table = screen.getAllByTestId('datatable-stub')[0];
    const technicalBox = screen.getByRole('region', { name: 'Linderos Técnicos' });

    expect(within(table).queryByText('TIPO')).not.toBeInTheDocument();
    expect(within(table).getByText('TRADICIONAL VISIBLE')).toBeInTheDocument();
    expect(within(table).queryByText('TÉCNICO NO VISIBLE')).not.toBeInTheDocument();
    expect(table.compareDocumentPosition(technicalBox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, 60000);

  test('fun_n_4 renderiza todos los linderos técnicos dentro de un único tbody con dos filas por lindero', async () => {
    await act(async () => {
      render(<MemoryRouter><FUNN4 {...baseProps} currentItem={{
        ...minimalCurrentItem,
        fun_4s: [{ id: 1, coord: 'TRADICIONAL VISIBLE', longitud: '10', colinda: 'Predio tradicional' }],
        fun_4_technicals: [TECHNICAL_BOUNDARY, {
          id: 3,
          lindero: 'SUR',
          puntoInicialEtiqueta: 'P03',
          puntoInicialX: '300.25',
          puntoInicialY: '400.50',
          puntoFinalEtiqueta: 'P04',
          puntoFinalX: '301.25',
          puntoFinalY: '401.50',
          distancia: '1.414',
          colindante: 'Segundo predio técnico',
        }],
      }} /></MemoryRouter>);
    });

    const technicalBox = screen.getByRole('region', { name: 'Linderos Técnicos' });
    const technicalTable = within(technicalBox).getByRole('table');
    const tableBodies = technicalTable.querySelectorAll('tbody');

    expect(within(screen.getAllByTestId('datatable-stub')[0]).queryByText('P01')).not.toBeInTheDocument();
    expect(tableBodies).toHaveLength(1);
    expect(technicalTable.querySelectorAll('colgroup > col')).toHaveLength(11);
    expect(tableBodies[0].querySelectorAll(':scope > tr')).toHaveLength(4);

    const [firstRow, secondRow, thirdRow, fourthRow] = tableBodies[0].querySelectorAll(':scope > tr');
    const sharedCells = firstRow.querySelectorAll('[rowspan="2"]');

    expect(firstRow.children).toHaveLength(11);
    expect(secondRow.children).toHaveLength(4);
    expect(thirdRow.children).toHaveLength(11);
    expect(fourthRow.children).toHaveLength(4);
    expect(sharedCells).toHaveLength(7);
    sharedCells.forEach(cell => expect(cell).toHaveAttribute('aria-rowspan', '2'));
    expect(firstRow.querySelectorAll('[aria-label^="Eje"] [aria-hidden="true"]')).toHaveLength(2);
    expect(secondRow.querySelectorAll('[aria-label^="Eje"] [aria-hidden="true"]')).toHaveLength(2);
    expect(screen.getByLabelText('Etiqueta punto inicial del lindero 1, campo compartido por las dos filas')).toHaveValue('P01');
    expect(screen.getByLabelText('Punto inicial X del lindero 1')).toHaveValue('100.25');
    expect(screen.getByLabelText('Colindante del lindero 2, campo compartido por las dos filas')).toHaveValue('Segundo predio técnico');
  }, 60000);

  test('fun_n_4 conserva los errores de una fila técnica nueva y enfoca su primer campo inválido', async () => {
    FUNService.update_fun4TechnicalBatch.mockClear();
    await act(async () => {
      render(<MemoryRouter><FUNN4 {...baseProps} /></MemoryRouter>);
    });

    const technicalBox = screen.getByRole('region', { name: 'Linderos Técnicos' });
    fireEvent.click(within(technicalBox).getByRole('button', { name: /^añadir$/i }));
    fireEvent.change(screen.getByLabelText('Cantidad de linderos nuevos'), { target: { value: '1' } });
    fireEvent.click(within(technicalBox).getByRole('button', { name: 'CREAR FILAS' }));
    fireEvent.click(within(technicalBox).getByRole('button', { name: 'GUARDAR LINDEROS TÉCNICOS' }));

    expect(screen.getByText('Ingrese el lindero.')).toBeInTheDocument();
    expect(screen.getByText('Ingrese el predio colindante.')).toBeInTheDocument();
    expect(screen.getByText('Ingrese una distancia mayor que cero.')).toBeInTheDocument();
    expect(screen.getByLabelText('Lindero del lindero 1, campo compartido por las dos filas')).toHaveClass('is-invalid');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Lindero del lindero 1, campo compartido por las dos filas')));
    expect(FUNService.update_fun4TechnicalBatch).not.toHaveBeenCalled();
  }, 60000);

  test('fun_n_4 guarda la edición de un lindero técnico existente', async () => {
    FUNService.update_fun4TechnicalBatch.mockClear();
    FUNService.update_fun4TechnicalBatch.mockResolvedValueOnce({ data: { boundaries: [{ ...TECHNICAL_BOUNDARY, puntoInicialX: '102.25' }] } });

    await act(async () => {
      render(<MemoryRouter><FUNN4 {...baseProps} currentItem={{ ...minimalCurrentItem, fun_4_technicals: [TECHNICAL_BOUNDARY] }} /></MemoryRouter>);
    });

    fireEvent.change(screen.getByLabelText('Punto inicial X del lindero 1'), { target: { value: '102.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'GUARDAR LINDEROS TÉCNICOS' }));

    await waitFor(() => expect(FUNService.update_fun4TechnicalBatch).toHaveBeenCalledWith({
      fun0Id: 1,
      boundaries: [{ clientId: 'tecnico-2', ...TECHNICAL_BOUNDARY, puntoInicialX: '102.25' }],
      deletedIds: [],
    }));
    await waitFor(() => expect(baseProps.requestUpdate).toHaveBeenCalledWith(1));
  }, 60000);

  test('fun_n_4 confirma la eliminación de un lindero técnico existente antes de guardarla', async () => {
    FUNService.update_fun4TechnicalBatch.mockClear();
    FUNService.update_fun4TechnicalBatch.mockResolvedValueOnce({ data: { boundaries: [] } });

    await act(async () => {
      render(<MemoryRouter><FUNN4 {...baseProps} currentItem={{ ...minimalCurrentItem, fun_4_technicals: [TECHNICAL_BOUNDARY] }} /></MemoryRouter>);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar lindero técnico 1' }));

    await waitFor(() => expect(screen.queryByLabelText('Lindero del lindero 1, campo compartido por las dos filas')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'GUARDAR LINDEROS TÉCNICOS' }));

    await waitFor(() => expect(FUNService.update_fun4TechnicalBatch).toHaveBeenCalledWith({
      fun0Id: 1,
      boundaries: [],
      deletedIds: [2],
    }));
  }, 60000);
});

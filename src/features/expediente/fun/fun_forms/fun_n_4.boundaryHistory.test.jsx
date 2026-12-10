/**
 * FUN 4 "Historial de linderos": loaded once per FUN, collapsed behind a toggle, reloaded after a traditional
 * boundary is created or deleted, and quiet on an older backend without the route. Also covers the traditional
 * create guards and the technical boundary batch table.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/shared/api/http-common', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock('@/features/expediente/api/fun.service', () => ({
  default: {
    getTraditionalBoundaryChangeLog: vi.fn(),
    create_fun4: vi.fn(),
    delete_4: vi.fn(),
    update_fun4TechnicalBatch: vi.fn(),
  },
}));

vi.mock('@/shared/utils/swalAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  swalConfirm: vi.fn(() => Promise.resolve({ isConfirmed: true })),
  swalError: vi.fn(),
  swalLoading: vi.fn(),
  swalSuccess: vi.fn(),
}));

vi.mock('@/shared/components/data-table-bridge', () => ({
  default: ({ columns = [], data = [] }) => React.createElement('div', null, data.map((row) => (
    React.createElement('div', { key: row.rowKey }, columns.map((column, index) => (
      React.createElement('span', { key: index }, column.cell ? column.cell(row) : null)
    )))
  ))),
}));

import FUNN4 from './fun_n_4';
import FUNService from '@/features/expediente/api/fun.service';
import { swalConfirm, swalError, swalSuccess } from '@/shared/utils/swalAdapter';

const swaMsg = {
  title_wait: 'Espere...', text_wait: 'Procesando...', generic_eror_title: 'Error', generic_error_text: 'Error genérico',
  publish_success_title: 'Éxito', publish_success_text: 'Operación exitosa', text_footer: 'Footer',
};
const currentItem = {
  id: 3,
  fun_4s: [{ id: 40, coord: 'NORTE', longitud: '10', colinda: 'Lote 2' }],
  fun_4_technicals: [],
  fun_53s: [{ version: 1, name: 'María', surname: 'Pérez' }],
};
const renderForm = (requestUpdate = vi.fn()) => render(
  <FUNN4 swaMsg={swaMsg} currentItem={currentItem} currentVersion={1} requestUpdate={requestUpdate} />,
);

const ENTRIES = [
  {
    id: 2, fun4Id: 40, operation: 'ELIMINACION', phase: 'ACTUALIZACION', createdAt: '2026-10-02T10:00:00Z',
    previousValue: JSON.stringify({ coord: 'SUR', longitud: '8', colinda: 'Vía' }), nextValue: '',
  },
  {
    id: 1, fun4Id: 40, operation: 'CREACION', phase: 'RADICACION', createdAt: '2026-10-01T10:00:00Z',
    previousValue: '', nextValue: JSON.stringify({ coord: 'NORTE', longitud: '10', colinda: 'Lote 2' }),
  },
];

function deferred() {
  let resolve;
  const promise = new Promise((next) => { resolve = next; });
  return { promise, resolve };
}

const openHistory = (user) => user.click(screen.getByRole('button', { name: /Ver historial de linderos/ }));
const addTraditional = () => screen.getAllByRole('button', { name: /AÑADIR ITEM/ })[0];

describe('FUN 4 traditional boundary history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getTraditionalBoundaryChangeLog.mockResolvedValue({ data: ENTRIES });
    FUNService.create_fun4.mockResolvedValue({ data: 'OK' });
    FUNService.delete_4.mockResolvedValue({ data: 'OK' });
  });

  test('loads the history only when opened and shows it', async () => {
    const user = userEvent.setup();
    renderForm();

    const toggle = screen.getByRole('button', { name: 'Ver historial de linderos' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(FUNService.getTraditionalBoundaryChangeLog).not.toHaveBeenCalled();

    await user.click(toggle);

    expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledWith(3);
    const table = await screen.findByRole('table');
    ['REGISTRO ANTERIOR', 'REGISTRO NUEVO'].forEach(label => expect(screen.getByRole('columnheader', { name: label })).toBeInTheDocument());
    expect(table).toHaveTextContent('ELIMINACIÓN');
    expect(table).toHaveTextContent('SUR | 8 m | Vía');
    expect(table).toHaveTextContent('NORTE | 10 m | Lote 2');
    expect(table).toHaveTextContent('María Pérez');

    await user.click(screen.getByRole('button', { name: 'Ocultar historial de linderos' }));
    expect(screen.getByRole('button', { name: 'Ver historial de linderos (2)' })).toBeInTheDocument();
  });

  test('shows the empty state', async () => {
    const user = userEvent.setup();
    FUNService.getTraditionalBoundaryChangeLog.mockResolvedValue({ data: [] });
    renderForm();

    await openHistory(user);

    expect(await screen.findByText('No hay cambios registrados.')).toBeInTheDocument();
  });

  test('a create while the history is closed marks it stale and it reloads on the next open', async () => {
    const user = userEvent.setup();
    renderForm();
    await openHistory(user);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Ocultar historial de linderos' }));

    await user.type(document.getElementById('f_42_tradicional'), '12');
    await user.type(document.getElementById('f_43_tradicional'), 'Lote 9');
    await user.click(addTraditional());
    await waitFor(() => expect(FUNService.create_fun4).toHaveBeenCalledTimes(1));
    expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(1);

    await openHistory(user);
    await waitFor(() => expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(2));
  });

  test('a delete reloads the open history without hiding its rows, and a failed reload keeps them with the error', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    const reload = deferred();
    renderForm(requestUpdate);
    await openHistory(user);
    await screen.findByRole('table');

    FUNService.getTraditionalBoundaryChangeLog.mockReturnValueOnce(reload.promise);
    await user.click(screen.getAllByRole('button').find(button => button.className.includes('destructive')));

    await waitFor(() => expect(FUNService.delete_4).toHaveBeenCalledWith(40));
    await waitFor(() => expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(2));
    expect(requestUpdate).toHaveBeenCalledWith(3);
    expect(screen.getByRole('table')).toHaveTextContent('ELIMINACIÓN');
    expect(screen.getByText('Actualizando historial de linderos...')).toBeInTheDocument();

    await act(async () => reload.resolve(Promise.reject({ response: { status: 500, data: { message: 'Falla de base de datos' } } })));

    expect(await screen.findByRole('alert')).toHaveTextContent('Falla de base de datos');
    expect(screen.getByRole('table')).toHaveTextContent('ELIMINACIÓN');
  });

  test('stays quiet on an older backend without the route', async () => {
    const user = userEvent.setup();
    FUNService.getTraditionalBoundaryChangeLog.mockRejectedValue({ response: { status: 404, data: 'Cannot GET' } });
    renderForm();

    await openHistory(user);

    expect(await screen.findByText('El historial de linderos no está disponible en este servidor.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('shows a server error inline', async () => {
    const user = userEvent.setup();
    FUNService.getTraditionalBoundaryChangeLog.mockRejectedValue({ response: { status: 500, data: { message: 'Falla de base de datos' } } });
    renderForm();

    await openHistory(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Falla de base de datos');
  });
});

describe('FUN 4 boundary create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getTraditionalBoundaryChangeLog.mockResolvedValue({ data: [] });
    FUNService.create_fun4.mockResolvedValue({ data: 'OK' });
  });

  async function fillTraditional(user) {
    await user.selectOptions(document.getElementById('f_41_tradicional'), 'SUR');
    await user.type(document.getElementById('f_42_tradicional'), '12');
    await user.type(document.getElementById('f_43_tradicional'), 'Lote 9');
  }

  test('clears the traditional inputs after a successful create and keeps them while the history toggles', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillTraditional(user);
    await openHistory(user);
    expect(document.getElementById('f_42_tradicional')).toHaveValue('12');

    await user.click(addTraditional());

    await waitFor(() => expect(FUNService.create_fun4).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.getElementById('f_42_tradicional')).toHaveValue(''));
    expect(document.getElementById('f_43_tradicional')).toHaveValue('');
    expect(document.getElementById('f_41_tradicional')).toHaveValue('NORTE');
  });

  test('keeps the typed values when the create fails', async () => {
    const user = userEvent.setup();
    FUNService.create_fun4.mockRejectedValue({ response: { status: 500 } });
    renderForm();
    await fillTraditional(user);

    await user.click(addTraditional());

    await waitFor(() => expect(swalError).toHaveBeenCalled());
    expect(document.getElementById('f_41_tradicional')).toHaveValue('SUR');
    expect(document.getElementById('f_42_tradicional')).toHaveValue('12');
    expect(document.getElementById('f_43_tradicional')).toHaveValue('Lote 9');
  });

  test('a double click creates a single boundary', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    FUNService.create_fun4.mockReturnValue(pending.promise);
    renderForm();
    await fillTraditional(user);

    const button = addTraditional();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    await waitFor(() => expect(FUNService.create_fun4).toHaveBeenCalledTimes(1));

    await act(async () => pending.resolve({ data: 'OK' }));
    expect(FUNService.create_fun4).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button).not.toBeDisabled());
  });
});

describe('FUN 4 technical boundary batch', () => {
  const TECHNICAL_VALUES = {
    lindero: 'L1', colindante: 'Vía', puntoInicialEtiqueta: 'A', puntoInicialX: '1,5', puntoInicialY: '2',
    puntoFinalEtiqueta: 'B', puntoFinalX: '3', puntoFinalY: '4', distancia: '5',
  };
  const EXISTING = { id: 7, ...TECHNICAL_VALUES, rumbo: 'N 45 E' };
  const renderTechnical = (fun4Technicals = [], requestUpdate = vi.fn()) => render(
    <FUNN4 swaMsg={swaMsg} currentItem={{ ...currentItem, fun_4_technicals: fun4Technicals }} currentVersion={1} requestUpdate={requestUpdate} />,
  );
  const technicalBox = () => screen.getByRole('region', { name: 'Linderos Técnicos' });
  const saveButton = () => screen.getByRole('button', { name: 'GUARDAR LINDEROS TÉCNICOS' });

  async function addRows(user, count) {
    await user.click(screen.getByRole('button', { name: /^AÑADIR$/ }));
    await user.clear(screen.getByLabelText('Cantidad de linderos nuevos'));
    await user.type(screen.getByLabelText('Cantidad de linderos nuevos'), count);
    await user.click(screen.getByRole('button', { name: 'CREAR FILAS' }));
  }

  async function fillRow(user, rowKey, values = TECHNICAL_VALUES) {
    for (const [field, value] of Object.entries(values)) {
      await user.type(document.getElementById(`f_4t_${rowKey}_${field}`), value);
    }
  }

  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getTraditionalBoundaryChangeLog.mockResolvedValue({ data: [] });
    FUNService.update_fun4TechnicalBatch.mockResolvedValue({ data: { boundaries: [] } });
  });

  test('rejects a quantity that is not an integer between 1 and 100', async () => {
    const user = userEvent.setup();
    renderTechnical();

    for (const value of ['0', '101', '2.5', 'abc']) {
      await addRows(user, value);
      expect(screen.getByRole('alert')).toHaveTextContent('Ingrese una cantidad entera entre 1 y 100.');
      await user.click(screen.getByRole('button', { name: 'CANCELAR' }));
    }
    expect(technicalBox().querySelector('table')).toBeNull();
  });

  test('adds the requested number of editable rows and keeps the save disabled until something changes', async () => {
    const user = userEvent.setup();
    renderTechnical([EXISTING]);

    expect(document.getElementById('f_4t_tecnico-7_lindero')).toHaveValue('L1');
    expect(saveButton()).toBeDisabled();

    await addRows(user, '3');

    expect(technicalBox().querySelectorAll('tbody > tr')).toHaveLength(8);
    expect(document.getElementById('f_4t_nuevo-3_lindero')).toHaveValue('');
    expect(saveButton()).not.toBeDisabled();
  });

  test('sends new, edited and deleted rows in one batch and loads the saved rows', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    const second = { ...EXISTING, id: 8, lindero: 'L2' };
    FUNService.update_fun4TechnicalBatch.mockResolvedValue({
      data: { boundaries: [{ ...EXISTING, colindante: 'Vía 2' }, { ...TECHNICAL_VALUES, id: 9 }] },
    });
    renderTechnical([EXISTING, second], requestUpdate);

    await user.type(document.getElementById('f_4t_tecnico-7_colindante'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Eliminar lindero técnico 2' }));
    expect(swalConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'ELIMINAR ESTE LINDERO' }));
    await waitFor(() => expect(document.getElementById('f_4t_tecnico-8_lindero')).toBeNull());
    await addRows(user, '1');
    await fillRow(user, 'nuevo-1');

    await user.click(saveButton());

    await waitFor(() => expect(FUNService.update_fun4TechnicalBatch).toHaveBeenCalledTimes(1));
    expect(FUNService.update_fun4TechnicalBatch).toHaveBeenCalledWith({
      fun0Id: 3,
      boundaries: [
        { clientId: 'tecnico-7', id: 7, ...TECHNICAL_VALUES, colindante: 'Vía 2' },
        { clientId: 'nuevo-1', ...TECHNICAL_VALUES },
      ],
      deletedIds: [8],
    });
    await waitFor(() => expect(swalSuccess).toHaveBeenCalled());
    expect(requestUpdate).toHaveBeenCalledWith(3);
    expect(document.getElementById('f_4t_tecnico-9_lindero')).toHaveValue('L1');
    expect(document.getElementById('f_4t_nuevo-1_lindero')).toBeNull();
    expect(saveButton()).toBeDisabled();
  });

  test('a new row is removed without confirmation and never sent', async () => {
    const user = userEvent.setup();
    renderTechnical();
    await addRows(user, '1');

    await user.click(screen.getByRole('button', { name: 'Eliminar lindero técnico 1' }));

    expect(swalConfirm).not.toHaveBeenCalled();
    expect(technicalBox().querySelector('table')).toBeNull();
    expect(saveButton()).toBeDisabled();
  });

  test('a double click sends a single batch', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    FUNService.update_fun4TechnicalBatch.mockReturnValue(pending.promise);
    renderTechnical();
    await addRows(user, '1');
    await fillRow(user, 'nuevo-1');

    const button = saveButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveTextContent('GUARDANDO...');

    await act(async () => pending.resolve({ data: { boundaries: [{ ...TECHNICAL_VALUES, id: 9 }] } }));
    expect(FUNService.update_fun4TechnicalBatch).toHaveBeenCalledTimes(1);
    expect(button).toHaveTextContent('GUARDAR LINDEROS TÉCNICOS');
  });

  test('shows the field errors the backend reports for a row and keeps the typed values', async () => {
    const user = userEvent.setup();
    FUNService.update_fun4TechnicalBatch.mockRejectedValue({
      response: { status: 400, data: { message: 'Invalid', invalidRows: [{ clientId: 'nuevo-1', invalidFields: ['puntoFinalX'] }] } },
    });
    renderTechnical();
    await addRows(user, '1');
    await fillRow(user, 'nuevo-1');

    await user.click(saveButton());

    expect(await screen.findByText('Ingrese una coordenada final X válida.')).toBeInTheDocument();
    expect(document.getElementById('f_4t_nuevo-1_puntoFinalX')).toHaveClass('is-invalid');
    expect(document.getElementById('f_4t_nuevo-1_lindero')).toHaveValue('L1');
  });

  test('a failed save keeps the rows and shows the server message', async () => {
    const user = userEvent.setup();
    FUNService.update_fun4TechnicalBatch.mockRejectedValue({ response: { status: 423, data: { message: 'Ventana de correcciones cerrada' } } });
    renderTechnical();
    await addRows(user, '1');
    await fillRow(user, 'nuevo-1');

    await user.click(saveButton());

    await waitFor(() => expect(swalError).toHaveBeenCalledWith(expect.objectContaining({ text: 'Ventana de correcciones cerrada' })));
    expect(document.getElementById('f_4t_nuevo-1_lindero')).toHaveValue('L1');
    expect(saveButton()).not.toBeDisabled();
  });
});

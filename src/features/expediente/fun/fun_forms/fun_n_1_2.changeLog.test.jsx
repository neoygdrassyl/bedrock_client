/**
 * FUN 1 (Identificación) and FUN 2 (Predio) change logs: they load for the current version, show REGISTRO ANTERIOR /
 * REGISTRO NUEVO, reload after a save, and only offer to revert the newest entry the backend can revert.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/shared/api/http-common', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
    post: vi.fn(() => Promise.resolve({ data: [] })),
    put: vi.fn(() => Promise.resolve({ data: [] })),
    delete: vi.fn(() => Promise.resolve({ data: [] })),
  },
}));

vi.mock('@/features/expediente/api/fun.service', () => ({
  default: {
    getIdentificationChangeLog: vi.fn(),
    getIdentificationReceiptStatus: vi.fn(),
    deleteIdentificationChangeLog: vi.fn(),
    update_1: vi.fn(),
    getPropertyChangeLog: vi.fn(),
    deletePropertyChangeLog: vi.fn(),
    update_2: vi.fn(),
  },
}));

vi.mock('@/shared/utils/swalAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  swalClose: vi.fn(),
  swalConfirm: vi.fn(() => Promise.resolve({ isConfirmed: true })),
  swalError: vi.fn(),
  swalLoading: vi.fn(),
  swalSuccess: vi.fn(),
}));

import FUNN1 from './fun_n_1';
import FUNN2 from './fun_n_2';
import FUNService from '@/features/expediente/api/fun.service';

function deferred() {
  let resolve;
  const promise = new Promise((next) => { resolve = next; });
  return { promise, resolve };
}

// Clicks a revert button twice while the first DELETE is pending (the button is re-enabled by hand to reach the guard).
async function clickRevertTwice(user, button, deleteMock) {
  await user.click(button);
  await waitFor(() => expect(deleteMock).toHaveBeenCalledTimes(1));
  button.disabled = false;
  await user.click(button);
}

const swaMsg = {
  title_wait: 'Espere...', text_wait: 'Procesando...', generic_eror_title: 'Error', generic_error_text: 'Error genérico',
  publish_success_title: 'Éxito', publish_success_text: 'Operación exitosa', text_footer: 'Footer',
};
const baseItem = { id: 1, model: 2022, version: 2, fun_1s: [], fun_2: null, fun_6s: [], fun_53s: [] };
const props = (currentItem, requestUpdate = vi.fn()) => ({
  translation: {}, swaMsg, globals: { id: '1' }, currentItem, currentVersion: 2, requestUpdate,
});
const fun1Item = { ...baseItem, fun_1s: [{ id: 10, version: 2, tipo: 'A', tramite: 'A' }] };
const fun2Item = { ...baseItem, fun_2: { id: 20, direccion: 'Calle 1' } };
const ID_LOG = 'Bitácora de cambios de Identificación';
const PROPERTY_LOG = 'Bitácora de cambios de Información del Predio';
const toggleOf = (name) => within(screen.getByRole('region', { name })).getByRole('button', { name: /(MOSTRAR|OCULTAR) BITÁCORA/ });

async function openLog(user, name) {
  await screen.findByRole('region', { name });
  await user.click(toggleOf(name));
}

describe('FUN 1 identification change log', () => {
  beforeAll(() => { window.user = { roleId: 1, name: 'Admin Test', id: 1 }; });
  afterAll(() => { delete window.user; });
  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getIdentificationChangeLog.mockResolvedValue({ data: [] });
    FUNService.getIdentificationReceiptStatus.mockResolvedValue({ data: { status: 'SIN DEFINIR' } });
    FUNService.deleteIdentificationChangeLog.mockResolvedValue({ data: { deletedId: 5 } });
    FUNService.update_1.mockResolvedValue({ data: 'OK' });
  });

  test('is closed by default and loads the current version only when opened', async () => {
    const user = userEvent.setup();
    render(<FUNN1 {...props(fun1Item)} />);

    const toggle = await screen.findByRole('button', { name: 'MOSTRAR BITÁCORA' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(FUNService.getIdentificationReceiptStatus).toHaveBeenCalledWith(1, 2));
    expect(FUNService.getIdentificationChangeLog).not.toHaveBeenCalled();

    await user.click(toggle);

    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledWith(1, 2));
    const log = screen.getByRole('region', { name: ID_LOG });
    expect(await within(log).findByText('No hay cambios registrados.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'OCULTAR BITÁCORA (0)' }));
    expect(screen.getByRole('button', { name: 'MOSTRAR BITÁCORA (0)' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(log).queryByText('No hay cambios registrados.')).toBeNull();
    expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(1);
  }, 30000);

  test('opens itself and cannot be hidden while there are unsaved draft rows', async () => {
    const user = userEvent.setup();
    render(<FUNN1 {...props(fun1Item)} />);
    await screen.findByRole('button', { name: 'MOSTRAR BITÁCORA' });

    await user.click(document.getElementById('f_act_tipo-D'));

    const toggle = await screen.findByRole('button', { name: /OCULTAR BITÁCORA/ });
    expect(toggle).toBeDisabled();
    expect(screen.getByText('1 cambio pendiente')).toBeInTheDocument();
    expect(screen.getByLabelText('category de cambio 1.1')).toBeInTheDocument();
    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(1));
  }, 30000);

  test('skips the log on the initial Radicación', async () => {
    render(<FUNN1 {...props(baseItem)} />);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(FUNService.getIdentificationChangeLog).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Bitácora de cambios de Identificación' })).not.toBeInTheDocument();
  }, 30000);

  test('shows previous and new values with their option labels', async () => {
    FUNService.getIdentificationChangeLog.mockResolvedValue({
      data: [{ id: 5, targetKey: 'tipo', targetId: '1.1', previousValue: 'A', nextValue: 'A,D', createdAt: '2026-10-02T10:00:00Z' }],
    });
    const user = userEvent.setup();
    render(<FUNN1 {...props(fun1Item)} />);
    await openLog(user, ID_LOG);

    const log = screen.getByRole('region', { name: ID_LOG });
    expect(await within(log).findByText('A. Licencia de Urbanización, D. Licencia de Construcción')).toBeInTheDocument();
    expect(within(log).getByRole('columnheader', { name: 'REGISTRO ANTERIOR' })).toBeInTheDocument();
    expect(within(log).queryByRole('columnheader', { name: 'ACTUALIZACIÓN' })).not.toBeInTheDocument();
  }, 30000);

  test('reloads an open log after a successful update', async () => {
    const user = userEvent.setup();
    render(<FUNN1 {...props(fun1Item)} />);
    await openLog(user, ID_LOG);
    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: /^ ?ACTUALIZAR/ }));

    await waitFor(() => expect(FUNService.update_1).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(2));
  }, 30000);

  test('a save while the log is closed marks it stale and it reloads on the next open', async () => {
    const user = userEvent.setup();
    render(<FUNN1 {...props(fun1Item)} />);
    await openLog(user, ID_LOG);
    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(1));
    await user.click(toggleOf(ID_LOG));

    await user.click(screen.getByRole('button', { name: /^ ?ACTUALIZAR/ }));
    await waitFor(() => expect(FUNService.update_1).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(1);

    await user.click(toggleOf(ID_LOG));
    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(2));
  }, 30000);

  test('reverts only the newest entry of the version, then reloads the FUN and the log', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    FUNService.getIdentificationChangeLog.mockResolvedValue({
      data: [
        { id: 5, targetKey: 'tipo', targetId: '1.1', createdAt: '2026-10-02T10:00:00Z' },
        { id: 4, targetKey: 'tipo', targetId: '1.1', createdAt: '2026-10-01T10:00:00Z' },
        { id: 3, targetKey: 'tramite', targetId: '1.2', createdAt: '2026-09-01T10:00:00Z' },
      ],
    });
    render(<FUNN1 {...props(fun1Item, requestUpdate)} />);
    await openLog(user, ID_LOG);

    const buttons = await screen.findAllByRole('button', { name: 'Revertir cambio 1.1' });
    expect(buttons).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Revertir cambio 1.2' })).not.toBeInTheDocument();
    await user.click(buttons[0]);

    await waitFor(() => expect(FUNService.deleteIdentificationChangeLog).toHaveBeenCalledWith(5));
    expect(requestUpdate).toHaveBeenCalledWith(1);
    await waitFor(() => expect(FUNService.getIdentificationChangeLog).toHaveBeenCalledTimes(2));
  }, 30000);

  test('sends a single revert DELETE while one is in flight', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    FUNService.getIdentificationChangeLog.mockResolvedValue({ data: [{ id: 5, targetKey: 'tipo', targetId: '1.1' }] });
    FUNService.deleteIdentificationChangeLog.mockReturnValue(pending.promise);
    render(<FUNN1 {...props(fun1Item)} />);
    await openLog(user, ID_LOG);

    await clickRevertTwice(user, await screen.findByRole('button', { name: 'Revertir cambio 1.1' }), FUNService.deleteIdentificationChangeLog);

    expect(FUNService.deleteIdentificationChangeLog).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ data: { deletedId: 5 } }));
  }, 30000);

  test('shows the restored value in the option inputs once the reverted FUN arrives', async () => {
    const user = userEvent.setup();
    const withActualizar = (tipo) => ({
      ...baseItem,
      fun_1s: [{
        id: 10, version: 2, tipo: tipo || 'A',
        anex2: { identificacion: { radicacion: { values: { tipo: 'A' } }, actualizar: { values: { tipo } } } },
      }],
    });
    FUNService.getIdentificationChangeLog.mockResolvedValue({
      data: [{ id: 5, targetKey: 'tipo', targetId: '1.1', previousValue: 'A', nextValue: 'A,D' }],
    });
    let view;
    const requestUpdate = vi.fn(() => view.rerender(<FUNN1 {...props(withActualizar(''), requestUpdate)} />));
    view = render(<FUNN1 {...props(withActualizar('A,D'), requestUpdate)} />);
    expect(document.getElementById('f_act_tipo-D')).toBeChecked();
    await openLog(user, ID_LOG);

    await user.click(await screen.findByRole('button', { name: 'Revertir cambio 1.1' }));

    await waitFor(() => expect(requestUpdate).toHaveBeenCalledWith(1));
    await waitFor(() => expect(document.getElementById('f_act_tipo-D')).not.toBeChecked());
    expect(document.getElementById('f_act_tipo-A')).not.toBeChecked();
  }, 30000);

  test('shows the server refusal of a revert inline', async () => {
    const user = userEvent.setup();
    FUNService.getIdentificationChangeLog.mockResolvedValue({ data: [{ id: 5, targetKey: 'tipo', targetId: '1.1' }] });
    FUNService.deleteIdentificationChangeLog.mockRejectedValue({ response: { status: 409, data: { message: 'Solo se puede eliminar el último cambio.' } } });
    render(<FUNN1 {...props(fun1Item)} />);
    await openLog(user, ID_LOG);

    await user.click(await screen.findByRole('button', { name: 'Revertir cambio 1.1' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo se puede eliminar el último cambio.');
  }, 30000);
});

describe('FUN 2 property change log', () => {
  beforeAll(() => { window.user = { roleId: 1, name: 'Admin Test', id: 1 }; });
  afterAll(() => { delete window.user; });
  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getPropertyChangeLog.mockResolvedValue({ data: { entries: [], receiptStatus: 'SIN DEFINIR' } });
    FUNService.deletePropertyChangeLog.mockResolvedValue({ data: { deletedId: 8, fun2: { id: 20 } } });
    FUNService.update_2.mockResolvedValue({ data: 'OK' });
  });

  test('loads with the form (its receipt status feeds the drafts) but is closed by default', async () => {
    const user = userEvent.setup();
    FUNService.getPropertyChangeLog.mockResolvedValue({
      data: { entries: [{ id: 8, targetKey: 'direccion', targetId: '2.1 Dirección actual', previousValue: 'Calle 0', nextValue: 'Calle 1' }] },
    });
    render(<FUNN2 {...props(fun2Item)} />);

    await waitFor(() => expect(FUNService.getPropertyChangeLog).toHaveBeenCalledWith(1, 2));
    const toggle = await screen.findByRole('button', { name: 'MOSTRAR BITÁCORA (1)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Calle 0')).toBeNull();

    await user.click(toggle);
    expect(screen.getByText('Calle 0')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'OCULTAR BITÁCORA (1)' }));
    expect(screen.queryByText('Calle 0')).toBeNull();
  }, 30000);

  test('reloads after a successful update whether the log is open or closed, keeping the rows while open', async () => {
    const user = userEvent.setup();
    const reload = deferred();
    FUNService.getPropertyChangeLog.mockResolvedValue({
      data: { entries: [{ id: 8, targetKey: 'direccion', targetId: '2.1 Dirección actual', previousValue: 'Calle 0', nextValue: 'Calle 1' }] },
    });
    render(<FUNN2 {...props(fun2Item)} />);
    await waitFor(() => expect(FUNService.getPropertyChangeLog).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: /^ ?ACTUALIZAR/ }));
    await waitFor(() => expect(FUNService.getPropertyChangeLog).toHaveBeenCalledTimes(2));

    await openLog(user, PROPERTY_LOG);
    FUNService.getPropertyChangeLog.mockReturnValueOnce(reload.promise);
    await user.click(screen.getByRole('button', { name: /^ ?ACTUALIZAR/ }));
    await waitFor(() => expect(FUNService.getPropertyChangeLog).toHaveBeenCalledTimes(3));
    expect(screen.getByText('Calle 0')).toBeInTheDocument();
    await act(async () => reload.resolve({ data: { entries: [] } }));
  }, 30000);

  test('opens itself and cannot be hidden while there are unsaved draft rows', async () => {
    const values = {
      direccion_ant: 'Calle 1 # 2-3', direccion: 'Calle 2 # 3-4', matricula_anterior: '300-12344', matricula: '300-12345',
      catastral: '68001010100010001', catastral_2: '680010101000100010000000000001',
    };
    const item = { ...baseItem, fun_2: { id: 20, ...values, anex2: { informacion_predio: { radicacion: { values }, actualizar: { values: {} } } } } };
    render(<FUNN2 {...props(item)} />);
    await screen.findByRole('button', { name: /MOSTRAR BITÁCORA/ });

    fireEvent.change(screen.getByLabelText('Valor de Dirección actual'), { target: { value: 'Carrera 10 # 20-30' } });

    const toggle = await screen.findByRole('button', { name: /OCULTAR BITÁCORA/ });
    expect(toggle).toBeDisabled();
    expect(screen.getByText('1 cambio pendiente')).toBeInTheDocument();
  }, 30000);

  test('sends a single revert DELETE while one is in flight', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    FUNService.getPropertyChangeLog.mockResolvedValue({
      data: { entries: [{ id: 8, fun2Id: 20, funVersion: 2, targetKey: 'direccion', targetId: '2.1 Dirección actual' }] },
    });
    FUNService.deletePropertyChangeLog.mockReturnValue(pending.promise);
    render(<FUNN2 {...props(fun2Item)} />);
    await openLog(user, PROPERTY_LOG);

    await clickRevertTwice(user, await screen.findByRole('button', { name: 'Revertir cambio 2.1 Dirección actual' }), FUNService.deletePropertyChangeLog);

    expect(FUNService.deletePropertyChangeLog).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ data: { deletedId: 8 } }));
  }, 30000);

  test('reverts only the newest entry of each field, then reloads the FUN and the log', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    FUNService.getPropertyChangeLog.mockResolvedValue({
      data: {
        entries: [
          { id: 8, fun2Id: 20, funVersion: 2, targetKey: 'direccion', targetId: '2.1 Dirección actual', previousValue: 'Calle 0', nextValue: 'Calle 1', createdAt: '2026-10-02T10:00:00Z' },
          { id: 7, fun2Id: 20, funVersion: 2, targetKey: 'direccion', targetId: '2.1 Dirección actual', createdAt: '2026-10-01T10:00:00Z' },
          { id: 6, fun2Id: 20, funVersion: 2, targetKey: 'matricula', targetId: '2.2 Matrícula actual', createdAt: '2026-09-01T10:00:00Z' },
        ],
        receiptStatus: 'SIN DEFINIR',
      },
    });
    render(<FUNN2 {...props(fun2Item, requestUpdate)} />);
    await openLog(user, PROPERTY_LOG);

    expect(await screen.findByText('Calle 0')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Revertir cambio 2.1 Dirección actual' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Revertir cambio 2.2 Matrícula actual' })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Revertir cambio 2.1 Dirección actual' }));

    await waitFor(() => expect(FUNService.deletePropertyChangeLog).toHaveBeenCalledWith(8));
    expect(requestUpdate).toHaveBeenCalledWith(1);
    await waitFor(() => expect(FUNService.getPropertyChangeLog).toHaveBeenCalledTimes(2));
  }, 30000);
});

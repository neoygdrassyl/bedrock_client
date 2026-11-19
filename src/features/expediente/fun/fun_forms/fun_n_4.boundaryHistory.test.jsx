/**
 * FUN 4 "Historial de linderos": loaded once per FUN, collapsed behind a toggle, reloaded after a traditional
 * boundary is created or deleted, and quiet on an older backend without the route.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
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
    create_fun4Technical: vi.fn(),
    delete_4Technical: vi.fn(),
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

describe('FUN 4 traditional boundary history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getTraditionalBoundaryChangeLog.mockResolvedValue({ data: ENTRIES });
    FUNService.create_fun4.mockResolvedValue({ data: 'OK' });
    FUNService.delete_4.mockResolvedValue({ data: 'OK' });
  });

  test('loads the history of the FUN and shows it behind the toggle', async () => {
    const user = userEvent.setup();
    renderForm();

    expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledWith(3);
    const toggle = await screen.findByRole('button', { name: 'Ver historial de linderos (2)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table')).toBeNull();

    await user.click(toggle);

    const table = screen.getByRole('table');
    ['REGISTRO ANTERIOR', 'REGISTRO NUEVO'].forEach(label => expect(screen.getByRole('columnheader', { name: label })).toBeInTheDocument());
    expect(table).toHaveTextContent('ELIMINACIÓN');
    expect(table).toHaveTextContent('SUR | 8 m | Vía');
    expect(table).toHaveTextContent('NORTE | 10 m | Lote 2');
    expect(table).toHaveTextContent('María Pérez');
  });

  test('shows the empty state', async () => {
    const user = userEvent.setup();
    FUNService.getTraditionalBoundaryChangeLog.mockResolvedValue({ data: [] });
    renderForm();

    await user.click(await screen.findByRole('button', { name: 'Ver historial de linderos (0)' }));

    expect(await screen.findByText('No hay cambios registrados.')).toBeInTheDocument();
  });

  test('reloads after a traditional boundary is created and keeps typed values when the history toggles', async () => {
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(1));

    await user.type(document.getElementById('f_42_tradicional'), '12');
    await user.type(document.getElementById('f_43_tradicional'), 'Lote 9');
    await user.click(await screen.findByRole('button', { name: 'Ver historial de linderos (2)' }));
    expect(document.getElementById('f_42_tradicional')).toHaveValue('12');

    await user.click(screen.getAllByRole('button', { name: /AÑADIR ITEM/ })[0]);

    await waitFor(() => expect(FUNService.create_fun4).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(2));
  });

  test('reloads after a traditional boundary is deleted', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    renderForm(requestUpdate);
    await waitFor(() => expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(1));

    await user.click(screen.getAllByRole('button').find(button => button.className.includes('destructive')));

    await waitFor(() => expect(FUNService.delete_4).toHaveBeenCalledWith(40));
    await waitFor(() => expect(FUNService.getTraditionalBoundaryChangeLog).toHaveBeenCalledTimes(2));
    expect(requestUpdate).toHaveBeenCalledWith(3);
  });

  test('stays quiet on an older backend without the route', async () => {
    const user = userEvent.setup();
    FUNService.getTraditionalBoundaryChangeLog.mockRejectedValue({ response: { status: 404, data: 'Cannot GET' } });
    renderForm();

    await user.click(await screen.findByRole('button', { name: 'Ver historial de linderos (0)' }));

    expect(await screen.findByText('El historial de linderos no está disponible en este servidor.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('shows a server error inline', async () => {
    const user = userEvent.setup();
    FUNService.getTraditionalBoundaryChangeLog.mockRejectedValue({ response: { status: 500, data: { message: 'Falla de base de datos' } } });
    renderForm();

    await user.click(await screen.findByRole('button', { name: 'Ver historial de linderos (0)' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Falla de base de datos');
  });
});

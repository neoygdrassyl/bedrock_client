/**
 * FUN 3, 5.1, 5.2 and 5.3 party change logs: each form shows its own log, asks for its own section, and reloads an
 * open log after a successful save.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    getPartyChangeLog: vi.fn(),
    create_fun3: vi.fn(),
    create_fun51: vi.fn(),
    update_52: vi.fn(),
    create_fun53: vi.fn(),
    update_53: vi.fn(),
  },
}));

vi.mock('@/features/professionals/api/profesionals.service', () => ({
  default: { getByName: vi.fn(() => Promise.resolve({ data: [] })), createOrFind: vi.fn(() => Promise.resolve({ data: {} })) },
}));

vi.mock('@/shared/utils/swalAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  swalClose: vi.fn(),
  swalConfirm: vi.fn(() => Promise.resolve({ isConfirmed: true })),
  swalError: vi.fn(),
  swalLoading: vi.fn(),
  swalSuccess: vi.fn(),
}));

vi.mock('@/shared/components/data-table-bridge', () => ({
  default: ({ columns = [], data = [] }) => React.createElement('div', { 'data-testid': 'datatable-stub' }, data.map((row) => (
    React.createElement('div', { key: row.id }, columns.map((column, index) => (
      React.createElement('span', { key: index }, column.cell ? column.cell(row) : null)
    )))
  ))),
}));

vi.mock('@/shared/components/vizualizer.component', () => ({ default: () => null }));

import FUNN3 from './fun_n_3';
import FUNN51 from './fun_n_51';
import FUNN52 from './fun_n_52';
import FUNN53 from './fun_n_53';
import FUNService from '@/features/expediente/api/fun.service';
import http from '@/shared/api/http-common';

const swaMsg = {
  title_wait: 'Espere...', text_wait: 'Procesando...', generic_eror_title: 'Error', generic_error_text: 'Error genérico',
  publish_success_title: 'Éxito', publish_success_text: 'Operación exitosa', text_footer: 'Footer',
};
const currentItem = {
  id: 7, model: 2022, version: 1, fun_1s: [], fun_3s: [], fun_6s: [], fun_51s: [], fun_52s: [], fun_53s: [],
};
const baseProps = { translation: {}, swaMsg, globals: { id: '1' }, currentItem, currentVersion: 1, requestUpdate: vi.fn() };

const sectionLog = (section) => document.querySelector(`[data-party-change-log="${section}"]`);

async function openLog(user, section) {
  await user.click(within(sectionLog(section)).getByRole('button', { name: /mostrar/i }));
  await waitFor(() => expect(FUNService.getPartyChangeLog).toHaveBeenCalledTimes(1));
}

async function expectReloadedOnly(section) {
  await waitFor(() => expect(FUNService.getPartyChangeLog).toHaveBeenCalledTimes(2));
  expect(FUNService.getPartyChangeLog.mock.calls.every(([id, calledSection]) => id === 7 && calledSection === section)).toBe(true);
}

describe('party change logs in the FUN Actualizar forms', () => {
  beforeAll(() => {
    window.user = { roleId: 1, name: 'Admin Test', id: 1 };
  });
  afterAll(() => {
    delete window.user;
  });
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockImplementation(() => Promise.resolve({ data: [] }));
    FUNService.getPartyChangeLog.mockResolvedValue({ data: { entries: [] } });
    ['create_fun3', 'create_fun51', 'update_52', 'create_fun53', 'update_53'].forEach((method) => {
      FUNService[method].mockResolvedValue({ data: 'OK' });
    });
  });

  test.each([
    ['FUN_3', FUNN3, 'Bitácora de cambios FUN 3'],
    ['FUN_51', FUNN51, 'Bitácora de cambios FUN 5.1'],
    ['FUN_52', FUNN52, 'Bitácora de cambios FUN 5.2'],
    ['FUN_53', FUNN53, 'Bitácora de cambios FUN 5.3'],
  ])('%s shows its own collapsed log and loads that section when opened', async (section, Form, label) => {
    const user = userEvent.setup();
    render(<Form {...baseProps} />);

    expect(document.querySelectorAll('[data-party-change-log]')).toHaveLength(1);
    expect(screen.getByLabelText(label)).toHaveAttribute('data-party-change-log', section);
    expect(FUNService.getPartyChangeLog).not.toHaveBeenCalled();

    await openLog(user, section);
    expect(FUNService.getPartyChangeLog).toHaveBeenCalledWith(7, section, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(await within(sectionLog(section)).findByText('No hay cambios registrados.')).toBeInTheDocument();
  }, 30000);

  test('FUN 3 reloads its open log after a successful creation', async () => {
    const user = userEvent.setup();
    render(<FUNN3 {...baseProps} />);
    await openLog(user, 'FUN_3');

    await user.click(document.querySelector('#funn_3').parentElement.querySelector('input[type="checkbox"]'));
    fireEvent.submit(document.getElementById('form_fun_3_new'));

    await waitFor(() => expect(FUNService.create_fun3).toHaveBeenCalledTimes(1));
    await expectReloadedOnly('FUN_3');
  }, 30000);

  test('FUN 5.1 reloads its open log after a successful creation', async () => {
    const user = userEvent.setup();
    render(<FUNN51 {...baseProps} />);
    await openLog(user, 'FUN_51');

    await user.click(document.querySelector('#funn_51').parentElement.querySelector('input[type="checkbox"]'));
    fireEvent.submit(document.getElementById('form_fun_51_new'));

    await waitFor(() => expect(FUNService.create_fun51).toHaveBeenCalledTimes(1));
    await expectReloadedOnly('FUN_51');
  }, 30000);

  test('FUN 5.2 reloads its open log after a row update', async () => {
    const user = userEvent.setup();
    const row = {
      id: 77, fun0Id: 7, name: 'ANA', surname: 'PEREZ', id_number: '1098765432', role: 'ARQUITECTO PROYECTISTA',
      registration: 'A123', registration_date: '2005-01-10', supervision: 'N/A', sanction: 0, docs: '', active: '1',
    };
    render(<FUNN52 {...baseProps} currentItem={{ ...currentItem, fun_52s: [row] }} />);
    await openLog(user, 'FUN_52');

    await user.click(screen.getByRole('checkbox', { name: 'Profesional activo' }));

    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
    await expectReloadedOnly('FUN_52');
  }, 30000);

  test('FUN 5.3 reloads its open log after creating the responsible', async () => {
    const user = userEvent.setup();
    render(<FUNN53 {...baseProps} />);
    await openLog(user, 'FUN_53');

    await user.click(screen.getByRole('button', { name: /registrar responsable/i }));
    await user.type(document.querySelector('#f_533'), 'TITULAR');
    await user.click(screen.getByRole('button', { name: /actualizar item/i }));

    await waitFor(() => expect(FUNService.create_fun53).toHaveBeenCalledTimes(1));
    await expectReloadedOnly('FUN_53');
  }, 30000);

  test('FUN 5.3 reloads its open log after editing the responsible', async () => {
    const user = userEvent.setup();
    const responsible = { id: 9, version: 1, name: 'ANA', surname: 'PEREZ', role: 'TITULAR', id_number: '1' };
    render(<FUNN53 {...baseProps} currentItem={{ ...currentItem, fun_53s: [responsible] }} />);
    await openLog(user, 'FUN_53');

    await user.click(screen.getByRole('button', { name: 'Modificar responsable' }));
    await user.click(screen.getByRole('button', { name: /actualizar item/i }));

    await waitFor(() => expect(FUNService.update_53).toHaveBeenCalledTimes(1));
    await expectReloadedOnly('FUN_53');
  }, 30000);

  test('a failed save does not reload the log', async () => {
    const user = userEvent.setup();
    FUNService.create_fun51.mockRejectedValue({ response: { status: 500, data: { message: 'Falla' } } });
    render(<FUNN51 {...baseProps} />);
    await openLog(user, 'FUN_51');

    await user.click(document.querySelector('#funn_51').parentElement.querySelector('input[type="checkbox"]'));
    fireEvent.submit(document.getElementById('form_fun_51_new'));

    await waitFor(() => expect(FUNService.create_fun51).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(FUNService.getPartyChangeLog).toHaveBeenCalledTimes(1);
  }, 30000);
});

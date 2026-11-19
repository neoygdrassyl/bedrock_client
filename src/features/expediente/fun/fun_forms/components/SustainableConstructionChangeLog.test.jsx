import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../../../api/fun.service', () => ({
  default: {
    getSustainableConstructionChangeLog: vi.fn(),
    updateSustainableConstructionChangeLog: vi.fn(),
    deleteSustainableConstructionChangeLog: vi.fn(),
  },
}));

vi.mock('@/shared/utils/swalAdapter', () => ({
  swalConfirm: vi.fn(() => Promise.resolve({ isConfirmed: true })),
}));

import SustainableConstructionChangeLog from './SustainableConstructionChangeLog.jsx';
import FUNService from '../../../api/fun.service';
import { swalConfirm } from '@/shared/utils/swalAdapter';

const ENTRIES = [
  { id: 9, targetKey: 'a22', targetId: '2.2', previousValue: 'A', nextValue: 'B', createdAt: '2026-10-02T10:00:00Z', category: 'MODIFICACION' },
  { id: 8, targetKey: 'a1', targetId: '1', previousValue: '', nextValue: 'A', createdAt: '2026-10-01T10:00:00Z' },
];
const TABLE_NAME = 'Bitácora de cambios de construcción sostenible';

function renderLog(props = {}) {
  return render(<SustainableConstructionChangeLog fun0Id={4} version={2} enabled requestResponsibleName="Ana López" {...props} />);
}

const openButton = () => screen.getByRole('button', { name: 'Bitácora de construcción sostenible' });

function deferred() {
  let resolve;
  const promise = new Promise((next) => { resolve = next; });
  return { promise, resolve };
}

describe('SustainableConstructionChangeLog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    swalConfirm.mockResolvedValue({ isConfirmed: true });
    FUNService.getSustainableConstructionChangeLog.mockResolvedValue({ data: { entries: ENTRIES, receiptStatus: 'LYDF' } });
    FUNService.deleteSustainableConstructionChangeLog.mockResolvedValue({ data: { deletedId: 9 } });
    FUNService.updateSustainableConstructionChangeLog.mockImplementation((fun0Id, id, data) => Promise.resolve({ data: { ...ENTRIES[0], ...data } }));
  });

  test('starts collapsed and loads the version log only when opened', async () => {
    const user = userEvent.setup();
    renderLog();

    expect(openButton()).toHaveAttribute('aria-expanded', 'false');
    expect(FUNService.getSustainableConstructionChangeLog).not.toHaveBeenCalled();

    await user.click(openButton());

    expect(await screen.findByRole('region', { name: TABLE_NAME })).toBeInTheDocument();
    expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledWith(4, 2);
    expect(screen.getByRole('columnheader', { name: 'REGISTRO ANTERIOR' })).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getAllByText('Ana López')).toHaveLength(2);
  });

  test('shows the empty state when opened without saved changes', async () => {
    const user = userEvent.setup();
    FUNService.getSustainableConstructionChangeLog.mockResolvedValue({ data: { entries: [] } });
    renderLog();

    await user.click(openButton());

    expect(await screen.findByText('No hay cambios registrados.')).toBeInTheDocument();
  });

  test('is not rendered without a FUN 1 for the version', () => {
    renderLog({ enabled: false });

    expect(screen.queryByRole('button', { name: 'Bitácora de construcción sostenible' })).toBeNull();
    expect(FUNService.getSustainableConstructionChangeLog).not.toHaveBeenCalled();
  });

  test('stays quiet on an older backend without the route', async () => {
    const user = userEvent.setup();
    FUNService.getSustainableConstructionChangeLog.mockRejectedValue({ response: { status: 404, data: 'Cannot GET' } });
    renderLog();

    await user.click(openButton());

    expect(await screen.findByText('La bitácora de cambios no está disponible en este servidor.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('marks a closed log stale on save and reloads it on the next open', async () => {
    const user = userEvent.setup();
    const { rerender } = renderLog({ refreshToken: 0 });
    await user.click(openButton());
    await screen.findByRole('region', { name: TABLE_NAME });
    await user.click(screen.getByRole('button', { name: 'Ocultar bitácora de construcción sostenible' }));

    rerender(<SustainableConstructionChangeLog fun0Id={4} version={2} enabled refreshToken={1} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledTimes(1);

    await user.click(openButton());
    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledTimes(2));
  });

  test('reloads an open log on save keeping its rows, and keeps them with the error when the reload fails', async () => {
    const user = userEvent.setup();
    const reload = deferred();
    const { rerender } = renderLog({ refreshToken: 0 });
    await user.click(openButton());
    await screen.findByText('B');

    FUNService.getSustainableConstructionChangeLog.mockReturnValueOnce(reload.promise);
    rerender(<SustainableConstructionChangeLog fun0Id={4} version={2} enabled refreshToken={1} />);
    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledTimes(2));
    expect(screen.getByText('B')).toBeInTheDocument();

    await act(async () => reload.resolve(Promise.reject({ response: { status: 500, data: { message: 'Sin conexión' } } })));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    expect(screen.getByText('B')).toBeInTheDocument();
  });

  test('reverts only the newest entry, then reloads the FUN and the log', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    renderLog({ requestUpdate });
    await user.click(openButton());

    const buttons = await screen.findAllByRole('button', { name: /Revertir cambio/ });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]);

    await waitFor(() => expect(FUNService.deleteSustainableConstructionChangeLog).toHaveBeenCalledWith(4, 9));
    expect(requestUpdate).toHaveBeenCalledWith(4);
    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledTimes(2));
  });

  test('sends a single revert DELETE while one is in flight', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    FUNService.deleteSustainableConstructionChangeLog.mockReturnValue(pending.promise);
    renderLog();
    await user.click(openButton());

    const button = await screen.findByRole('button', { name: /Revertir cambio/ });
    await user.click(button);
    await waitFor(() => expect(FUNService.deleteSustainableConstructionChangeLog).toHaveBeenCalledTimes(1));
    button.disabled = false;
    await user.click(button);

    expect(FUNService.deleteSustainableConstructionChangeLog).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ data: { deletedId: 9 } }));
  });

  test('saves an edited support on blur', async () => {
    const user = userEvent.setup();
    renderLog();
    await user.click(openButton());

    const support = await screen.findByLabelText('support de cambio 2.2');
    await user.type(support, 'Acta');
    await user.tab();

    await waitFor(() => expect(FUNService.updateSustainableConstructionChangeLog).toHaveBeenCalledWith(4, 9, { support: 'Acta' }));
  });
});

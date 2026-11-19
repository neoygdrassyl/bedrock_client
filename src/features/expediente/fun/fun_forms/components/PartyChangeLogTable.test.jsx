import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { getPartyChangeLog } = vi.hoisted(() => ({
  getPartyChangeLog: vi.fn(),
}));

vi.mock('../../../api/fun.service', () => ({
  __esModule: true,
  default: { getPartyChangeLog },
}));

import PartyChangeLogTable from './PartyChangeLogTable.jsx';

function renderChangeLog(props = {}) {
  return render(<PartyChangeLogTable fun0Id={42} section="FUN_51" {...props} />);
}

function deferred() {
  let resolve;
  const promise = new Promise((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function renderSectionLogs({ refresh51 = 0, refresh52 = 0 } = {}) {
  return render(<>
    <PartyChangeLogTable fun0Id={42} refreshToken={refresh51} section="FUN_51" />
    <PartyChangeLogTable fun0Id={42} refreshToken={refresh52} section="FUN_52" />
  </>);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('PartyChangeLogTable', () => {
  it('starts collapsed without requesting the log', () => {
    renderChangeLog();

    const button = screen.getByRole('button', { name: /mostrar/i });
    const content = document.getElementById(button.getAttribute('aria-controls'));
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(content).not.toBeNull();
    expect(content).toHaveAttribute('hidden');
    expect(content.childElementCount).toBe(0);
    expect(screen.queryByRole('table')).toBeNull();
    expect(getPartyChangeLog).not.toHaveBeenCalled();
  });

  it('loads entries only when opened and displays the audit fields', async () => {
    const user = userEvent.setup();
    getPartyChangeLog.mockResolvedValue({
      data: {
        entries: [{
          id: 1,
          targetSection: 'FUN_51',
          targetId: 9,
          targetVersion: 3,
          operation: 'ACTUALIZACION',
          phase: 'RADICACION',
          previousValue: { name: 'Ana' },
          nextValue: { name: 'Beatriz' },
          responsibleName: 'María Pérez',
          createdAt: '2026-09-28T10:30:00.000Z',
        }],
      },
    });

    renderChangeLog({ responsibles: [{ version: 3, name: 'Ana', surname: 'López' }], version: 3 });
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    await waitFor(() => expect(getPartyChangeLog).toHaveBeenCalledTimes(1));
    expect(getPartyChangeLog).toHaveBeenCalledWith(42, 'FUN_51', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(await screen.findByRole('table')).toHaveTextContent('RADICACION');
    expect(screen.getByRole('table')).toHaveTextContent('ACTUALIZACION');
    expect(screen.getByRole('table')).toHaveTextContent('María Pérez');
    expect(screen.getByRole('table')).not.toHaveTextContent('Ana López');
    expect(screen.getByRole('table')).toHaveTextContent('Ana');
    expect(screen.getByRole('table')).toHaveTextContent('Beatriz');
    expect(screen.getByRole('button', { name: /ocultar/i })).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows the explicit legacy fallback when an event has no persisted actor name', async () => {
    const user = userEvent.setup();
    getPartyChangeLog.mockResolvedValue({
      data: { entries: [{ id: 2, responsibleName: 'Usuario que guardó el cambio' }] },
    });

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent('Usuario que guardó el cambio');

    getPartyChangeLog.mockResolvedValueOnce({ data: { entries: [{ id: 3, responsibleName: null }] } });
    await user.click(screen.getByRole('button', { name: /ocultar/i }));
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    expect(await screen.findByRole('table')).toHaveTextContent('Unknown actor (legacy record)');
  });

  it('shows an intentional empty state for an empty successful response', async () => {
    const user = userEvent.setup();
    getPartyChangeLog.mockResolvedValue({ data: { entries: [] } });

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    expect(await screen.findByText('No hay cambios registrados.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the panel collapsed and makes no request without a valid FUN id', async () => {
    const user = userEvent.setup();
    renderChangeLog({ fun0Id: 0 });

    const button = screen.getByRole('button', { name: /mostrar/i });
    expect(button).toBeDisabled();
    await user.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(getPartyChangeLog).not.toHaveBeenCalled();
  });

  it('shows a local error in the opened panel when the request fails', async () => {
    const user = userEvent.setup();
    let rejectRequest;
    const request = new Promise((resolve, reject) => { rejectRequest = reject; });
    getPartyChangeLog.mockReturnValue(request);

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    await waitFor(() => expect(getPartyChangeLog).toHaveBeenCalledTimes(1));
    await act(async () => {
      rejectRequest({ response: { data: { message: 'No autorizado' } } });
      await request.catch(() => {});
    });

    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent('No autorizado');
  });

  it('degrades quietly when an older backend has no party change log route', async () => {
    const user = userEvent.setup();
    getPartyChangeLog.mockRejectedValue({ response: { status: 404, data: '<pre>Cannot GET</pre>' } });

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    expect(await screen.findByText('La bitácora de cambios no está disponible en este servidor.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('No hay cambios registrados.')).toBeNull();
  });

  it('still alerts on a 404 that carries a server message', async () => {
    const user = userEvent.setup();
    getPartyChangeLog.mockRejectedValue({ response: { status: 404, data: { message: 'FUN not found.' } } });

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('FUN not found.');
  });

  it('labels each section with its FUN numbering', () => {
    render(<>
      <PartyChangeLogTable fun0Id={42} section="FUN_3" />
      <PartyChangeLogTable fun0Id={42} section="FUN_53" />
    </>);

    expect(screen.getByLabelText('Bitácora de cambios FUN 3')).toHaveAttribute('data-party-change-log', 'FUN_3');
    expect(screen.getByLabelText('Bitácora de cambios FUN 5.3')).toHaveAttribute('data-party-change-log', 'FUN_53');
  });

  it('treats a successful response without entries as a contract error', async () => {
    const user = userEvent.setup();
    getPartyChangeLog.mockResolvedValue({ data: { result: [] } });

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('formato esperado');
    expect(screen.queryByText('No hay cambios registrados.')).toBeNull();
  });

  it('keeps prior entries visibly stale when a refresh fails', async () => {
    const user = userEvent.setup();
    getPartyChangeLog
      .mockResolvedValueOnce({ data: { entries: [{ id: 4, phase: 'VIGENTE', operation: 'ACTUALIZACION' }] } })
      .mockRejectedValueOnce({ response: { data: { message: 'Sin conexión' } } });
    const { rerender } = renderChangeLog({ refreshToken: 0 });

    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    expect(await screen.findByRole('table')).toHaveTextContent('VIGENTE');
    rerender(<PartyChangeLogTable fun0Id={42} refreshToken={1} section="FUN_51" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('pueden estar desactualizados');
    expect(screen.getByRole('table')).toHaveTextContent('VIGENTE');
    expect(screen.getByText('Historial mostrado puede estar desactualizado.')).toBeTruthy();
  });

  it('deduplicates reopen attempts while a log request is pending', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    getPartyChangeLog.mockReturnValue(pendingRequest.promise);

    renderChangeLog();
    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    await user.click(screen.getByRole('button', { name: /ocultar/i }));
    await user.click(screen.getByRole('button', { name: /mostrar/i }));

    expect(getPartyChangeLog).toHaveBeenCalledTimes(1);

    await act(async () => pendingRequest.resolve({ data: { entries: [] } }));
  });

  it('aborts a pending request on unmount without applying its late response', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    getPartyChangeLog.mockReturnValue(pendingRequest.promise);
    const { unmount } = renderChangeLog();

    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    const signal = getPartyChangeLog.mock.calls[0][2].signal;
    unmount();

    expect(signal.aborted).toBe(true);
    await act(async () => pendingRequest.resolve({ data: { entries: [{ id: 1 }] } }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('refreshes the open changed section after its pending request settles without loading closed sections', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    getPartyChangeLog
      .mockReturnValueOnce(pendingRequest.promise)
      .mockResolvedValueOnce({ data: { entries: [{ id: 2, phase: 'RADICACION', operation: 'ACTUALIZACION' }] } });
    const { rerender } = renderSectionLogs();
    const section51 = within(screen.getByLabelText('Bitácora de cambios FUN 5.1'));

    await user.click(section51.getByRole('button', { name: /mostrar/i }));
    await waitFor(() => expect(getPartyChangeLog).toHaveBeenCalledTimes(1));
    expect(getPartyChangeLog).toHaveBeenLastCalledWith(42, 'FUN_51', expect.anything());

    rerender(<>
      <PartyChangeLogTable fun0Id={42} refreshToken={1} section="FUN_51" />
      <PartyChangeLogTable fun0Id={42} refreshToken={0} section="FUN_52" />
    </>);
    await act(async () => pendingRequest.resolve({ data: { entries: [] } }));

    await waitFor(() => expect(getPartyChangeLog).toHaveBeenCalledTimes(2));
    expect(getPartyChangeLog).toHaveBeenLastCalledWith(42, 'FUN_51', expect.anything());
    expect(await screen.findByRole('table')).toHaveTextContent('ACTUALIZACION');
  });

  it('drops a queued refresh when the user closes the panel before the pending request settles', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    getPartyChangeLog
      .mockReturnValueOnce(pendingRequest.promise)
      .mockResolvedValueOnce({ data: { entries: [] } });
    const { rerender } = renderChangeLog({ refreshToken: 0 });

    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    rerender(<PartyChangeLogTable fun0Id={42} refreshToken={1} section="FUN_51" />);
    await user.click(screen.getByRole('button', { name: /ocultar/i }));
    await act(async () => pendingRequest.resolve({ data: { entries: [] } }));

    expect(getPartyChangeLog).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /mostrar/i })).toHaveAttribute('aria-expanded', 'false');
  });

  it('fetches fresh history after a closed-panel mutation when reopened before the prior request settles', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    getPartyChangeLog
      .mockReturnValueOnce(pendingRequest.promise)
      .mockResolvedValueOnce({ data: { entries: [{ id: 5, phase: 'FRESCA', operation: 'ACTUALIZACION' }] } });
    const { rerender } = renderChangeLog({ refreshToken: 0 });

    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    await user.click(screen.getByRole('button', { name: /ocultar/i }));
    rerender(<PartyChangeLogTable fun0Id={42} refreshToken={1} section="FUN_51" />);
    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    await act(async () => pendingRequest.resolve({ data: { entries: [{ id: 6, phase: 'PREVIA', operation: 'ACTUALIZACION' }] } }));

    await waitFor(() => expect(getPartyChangeLog).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('table')).toHaveTextContent('FRESCA');
    expect(screen.queryByText('PREVIA')).toBeNull();
  });

  it('cancels and ignores a pending response when the FUN changes', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    getPartyChangeLog.mockReturnValue(pendingRequest.promise);
    const { rerender } = renderChangeLog();

    await user.click(screen.getByRole('button', { name: /mostrar/i }));
    const signal = getPartyChangeLog.mock.calls[0][2].signal;
    rerender(<PartyChangeLogTable fun0Id={43} section="FUN_51" />);

    await waitFor(() => expect(signal.aborted).toBe(true));
    await act(async () => pendingRequest.resolve({ data: { entries: [{ id: 3, phase: 'STALE' }] } }));
    expect(screen.getByRole('button', { name: /mostrar/i })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('STALE')).toBeNull();
  });
});

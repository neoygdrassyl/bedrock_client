import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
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

const ENTRIES = [
  { id: 9, targetKey: 'a22', targetId: '2.2', previousValue: 'A', nextValue: 'B', createdAt: '2026-10-02T10:00:00Z', category: 'MODIFICACION' },
  { id: 8, targetKey: 'a1', targetId: '1', previousValue: '', nextValue: 'A', createdAt: '2026-10-01T10:00:00Z' },
];
const LOG_NAME = 'Bitácora de cambios de construcción sostenible';

function renderLog(props = {}) {
  return render(<SustainableConstructionChangeLog fun0Id={4} version={2} enabled requestResponsibleName="Ana López" {...props} />);
}

describe('SustainableConstructionChangeLog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FUNService.getSustainableConstructionChangeLog.mockResolvedValue({ data: { entries: ENTRIES, receiptStatus: 'LYDF' } });
    FUNService.deleteSustainableConstructionChangeLog.mockResolvedValue({ data: { deletedId: 9 } });
    FUNService.updateSustainableConstructionChangeLog.mockImplementation((fun0Id, id, data) => Promise.resolve({ data: { ...ENTRIES[0], ...data } }));
  });

  test('loads the version log and shows previous and new values', async () => {
    renderLog();

    expect(await screen.findByRole('region', { name: LOG_NAME })).toBeInTheDocument();
    expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledWith(4, 2);
    expect(screen.getByRole('columnheader', { name: 'REGISTRO ANTERIOR' })).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getAllByText('Ana López')).toHaveLength(2);
  });

  test('stays hidden while there are no saved changes', async () => {
    FUNService.getSustainableConstructionChangeLog.mockResolvedValue({ data: { entries: [] } });
    renderLog();

    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByRole('region', { name: LOG_NAME })).toBeNull();
  });

  test('does not load without a FUN 1 for the version', () => {
    renderLog({ enabled: false });

    expect(FUNService.getSustainableConstructionChangeLog).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: LOG_NAME })).toBeNull();
  });

  test('stays hidden on an older backend without the route', async () => {
    FUNService.getSustainableConstructionChangeLog.mockRejectedValue({ response: { status: 404, data: 'Cannot GET' } });
    renderLog();

    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('region', { name: LOG_NAME })).toBeNull();
  });

  test('reloads when the annex is saved', async () => {
    const { rerender } = renderLog({ refreshToken: 0 });
    await screen.findByRole('region', { name: LOG_NAME });

    rerender(<SustainableConstructionChangeLog fun0Id={4} version={2} enabled refreshToken={1} />);

    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledTimes(2));
  });

  test('reverts only the newest entry, then reloads the FUN and the log', async () => {
    const user = userEvent.setup();
    const requestUpdate = vi.fn();
    renderLog({ requestUpdate });

    const buttons = await screen.findAllByRole('button', { name: /Revertir cambio/ });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]);

    await waitFor(() => expect(FUNService.deleteSustainableConstructionChangeLog).toHaveBeenCalledWith(4, 9));
    expect(requestUpdate).toHaveBeenCalledWith(4);
    await waitFor(() => expect(FUNService.getSustainableConstructionChangeLog).toHaveBeenCalledTimes(2));
  });

  test('saves an edited support on blur', async () => {
    const user = userEvent.setup();
    renderLog();

    const support = await screen.findByLabelText('support de cambio 2.2');
    await user.type(support, 'Acta');
    await user.tab();

    await waitFor(() => expect(FUNService.updateSustainableConstructionChangeLog).toHaveBeenCalledWith(4, 9, { support: 'Acta' }));
  });
});

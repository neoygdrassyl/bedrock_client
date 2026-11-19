import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import PropertyChangeLogTable from './PropertyChangeLogTable.jsx';
import IdentificationChangeLogTable from './IdentificationChangeLogTable.jsx';

describe('PropertyChangeLogTable', () => {
  const props = {
    entries: [],
    drafts: [],
    loading: false,
    error: '',
    deletingEntryId: null,
    onDraftChange: vi.fn(),
    onPersistedInputChange: vi.fn(),
    onPersistedChange: vi.fn(),
    onDelete: vi.fn(),
  };

  it('keeps its structure visible while the saved history is empty', () => {
    render(<PropertyChangeLogTable {...props} />);

    expect(screen.getByRole('region', { name: 'Bitácora de cambios de Información del Predio' })).toBeInTheDocument();
    expect(screen.getByText('No hay cambios registrados.')).toBeInTheDocument();
  });

  it('renders the requested audit columns for persisted property changes', () => {
    render(<PropertyChangeLogTable
      {...props}
      requestResponsibleName="Ana López"
      entries={[{
        id: 12,
        targetId: '2.1 Dirección actual',
        createdAt: '2026-09-16T12:00:00.000Z',
        responsibleName: 'Ana López',
        category: 'MODIFICACION',
        previousValue: 'Calle anterior',
        nextValue: 'Cambio de nomenclatura',
        support: 'Plano actualizado',
        receiptStatus: 'LYDF',
      }]}
    />);

    ['ID', 'FECHA', 'RESPONSABLE', 'CATEGORÍA', 'REGISTRO ANTERIOR', 'REGISTRO NUEVO', 'SOPORTE', 'RADICACIÓN', 'ACCIÓN'].forEach((column) => {
      expect(screen.getByRole('columnheader', { name: column })).toBeInTheDocument();
    });
    expect(screen.queryByRole('columnheader', { name: 'VR' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'ACTUALIZACIÓN' })).not.toBeInTheDocument();
    expect(screen.getByText('Calle anterior')).toBeInTheDocument();
    expect(screen.getByText('Cambio de nomenclatura')).toBeInTheDocument();
    expect(screen.getByText('2.1 Dirección actual')).toBeInTheDocument();
    expect(screen.getByText('Ana López')).toBeInTheDocument();
  });

  it('shows the request responsible instead of the change actor for persisted and draft property changes', () => {
    render(<PropertyChangeLogTable
      {...props}
      requestResponsibleName="María Pérez"
      drafts={[{
        targetKey: 'direccion',
        targetId: '2.1 Dirección actual',
        responsibleName: 'Usuario borrador',
        detectedAt: '2026-09-16T12:00:00.000Z',
      }]}
      entries={[{
        id: 12,
        targetId: '2.2 Matrícula actual',
        responsibleName: 'Usuario que guardó el cambio',
        category: 'MODIFICACION',
      }]}
    />);

    expect(screen.getAllByText('María Pérez')).toHaveLength(2);
    expect(screen.queryByText('Usuario borrador')).not.toBeInTheDocument();
    expect(screen.queryByText('Usuario que guardó el cambio')).not.toBeInTheDocument();
  });

  it('shows a visible fallback when the request responsible is unavailable', () => {
    render(<PropertyChangeLogTable
      {...props}
      entries={[{
        id: 12,
        targetId: '2.2 Matrícula actual',
        responsibleName: 'Usuario que guardó el cambio',
        category: 'MODIFICACION',
      }]}
    />);

    expect(screen.getByText('Sin responsable registrado')).toBeInTheDocument();
    expect(screen.queryByText('Usuario que guardó el cambio')).not.toBeInTheDocument();
  });

  it('renders an empty previous value as a dash and keeps an empty string blank', () => {
    render(<PropertyChangeLogTable
      {...props}
      entries={[{ id: 1, targetId: '2.3 Barrio', previousValue: null, nextValue: 'Centro' }]}
    />);

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Centro')).toBeInTheDocument();
  });

  it('labels the latest property action as a reversion and hides historical actions', () => {
    const onDelete = vi.fn();
    render(<PropertyChangeLogTable
      {...props}
      onDelete={onDelete}
      isEntryDeletable={(entry) => entry.id === 2}
      entries={[
        { id: 2, targetKey: 'direccion', targetId: '2.1 Dirección actual' },
        { id: 1, targetKey: 'direccion', targetId: '2.1 Dirección actual' },
      ]}
    />);

    const revertButtons = screen.getAllByRole('button', { name: 'Revertir cambio 2.1 Dirección actual' });
    expect(revertButtons).toHaveLength(1);
    fireEvent.click(revertButtons[0]);
    expect(onDelete).toHaveBeenCalledWith(2);
  });
});

describe('IdentificationChangeLogTable', () => {
  const props = {
    entries: [],
    drafts: [],
    loading: false,
    error: '',
    deletingEntryId: null,
    onDraftChange: vi.fn(),
    onPersistedInputChange: vi.fn(),
    onPersistedChange: vi.fn(),
    onDelete: vi.fn(),
  };

  it('stays hidden without rows unless keepVisible is set', () => {
    const { rerender } = render(<IdentificationChangeLogTable {...props} />);
    expect(screen.queryByRole('region', { name: 'Bitácora de cambios de Identificación' })).not.toBeInTheDocument();

    rerender(<IdentificationChangeLogTable {...props} keepVisible />);
    expect(screen.getByRole('region', { name: 'Bitácora de cambios de Identificación' })).toBeInTheDocument();
    expect(screen.getByText('No hay cambios registrados.')).toBeInTheDocument();
  });

  it('shows previous and new values formatted by the caller', () => {
    render(<IdentificationChangeLogTable
      {...props}
      formatChangeValue={(entry, value) => `label:${value}`}
      entries={[{ id: 3, targetId: '1.1', previousValue: 'A', nextValue: 'D' }]}
    />);

    expect(screen.getByRole('columnheader', { name: 'REGISTRO ANTERIOR' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'REGISTRO NUEVO' })).toBeInTheDocument();
    expect(screen.getByText('label:A')).toBeInTheDocument();
    expect(screen.getByText('label:D')).toBeInTheDocument();
  });
});

describe('collapsible change log', () => {
  const props = {
    entries: [{ id: 12, targetId: '2.1 Dirección actual', previousValue: 'Calle 0', nextValue: 'Calle 1' }],
    drafts: [],
    loading: false,
    error: '',
    deletingEntryId: null,
    onDraftChange: vi.fn(),
    onPersistedInputChange: vi.fn(),
    onPersistedChange: vi.fn(),
    onDelete: vi.fn(),
  };

  it('starts closed with the count and toggles its rows', () => {
    render(<PropertyChangeLogTable {...props} collapsible entryCount={1} />);

    const toggle = screen.getByRole('button', { name: 'MOSTRAR BITÁCORA (1)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Calle 0')).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByText('Calle 0')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'OCULTAR BITÁCORA (1)' }));
    expect(screen.queryByText('Calle 0')).toBeNull();
  });

  it('stays open with a pending badge and a disabled toggle while there are drafts', () => {
    const { rerender } = render(<PropertyChangeLogTable
      {...props}
      collapsible
      drafts={[{ targetKey: 'direccion', targetId: '2.1 Dirección actual' }, { targetKey: 'matricula', targetId: '2.2 Matrícula actual' }]}
    />);

    const toggle = screen.getByRole('button', { name: 'OCULTAR BITÁCORA' });
    expect(toggle).toBeDisabled();
    expect(screen.getByText('2 cambios pendientes')).toBeInTheDocument();
    expect(screen.getByLabelText('category de cambio 2.2 Matrícula actual')).toBeInTheDocument();

    rerender(<PropertyChangeLogTable {...props} collapsible drafts={[]} />);
    expect(screen.getByRole('button', { name: 'OCULTAR BITÁCORA' })).not.toBeDisabled();
    expect(screen.queryByText(/pendiente/)).toBeNull();
  });

  it('defers to a controlled open state', () => {
    const onToggle = vi.fn();
    render(<PropertyChangeLogTable {...props} collapsible expanded={false} onToggle={onToggle} />);

    fireEvent.click(screen.getByRole('button', { name: 'MOSTRAR BITÁCORA' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Calle 0')).toBeNull();
  });
});

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

vi.mock('@/shared/utils/swalAdapter', () => ({
  swalConfirm: vi.fn(() => Promise.resolve({ isConfirmed: false })),
  swalInfo: vi.fn(),
}));

vi.mock('@/shared/components/legacy-modal', () => ({
  LegacyModal: ({ isOpen, children }) => (isOpen ? <div>{children}</div> : null),
}));

import BlueprintReviewMatrix, { blueprintReviewObservationLines, blueprintReviewStatus } from '../features/expediente/records/arc/components/BlueprintReviewMatrix';

const blueprints = [
  { id: 1, id_public: 'A01', use: 'Planta' },
  { id: 2, id_public: 'A02', use: 'Fachada' },
];
const DIRECCION = 'band-0-criterion-0';
const FIRMAS = 'band-0-criterion-1';

function renderMatrix(props = {}) {
  const onSave = vi.fn(() => Promise.resolve());
  render(
    <BlueprintReviewMatrix
      blueprints={blueprints}
      professionals={[]}
      savedReview={{
        cells: { 1: { [DIRECCION]: 'no_cumple' } },
        verifications: { 'verification-1': 'no_cumple' },
      }}
      saving={false}
      finalizing={false}
      onSave={onSave}
      onFinalize={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />,
  );
  return { onSave };
}

describe('BlueprintReviewMatrix observations', () => {
  test('has no per-row "Añadir observación" buttons', () => {
    renderMatrix();
    expect(screen.queryByRole('button', { name: /Añadir observación/i })).toBeNull();
  });

  test('Observaciones opens the panel with one box per No cumple item', () => {
    renderMatrix();
    fireEvent.click(screen.getByRole('button', { name: 'Observaciones (2)' }));
    const panel = screen.getByRole('complementary', { name: 'Observaciones de ítems No cumple' });
    expect(panel).toHaveTextContent('Plano A01 / Rótulo: Dirección');
    expect(panel).toHaveTextContent('Plantas, cortes y fachadas a la misma escala');
    expect(screen.getAllByPlaceholderText('Añadir observación')).toHaveLength(2);
  });

  test('prefills a box with the saved observation linked to its criterion', () => {
    renderMatrix({
      savedReview: {
        cells: { 1: { [DIRECCION]: 'no_cumple' } },
        observations: { 1: [{ id: 'n1', text: 'Falta dirección', criterionId: DIRECCION }] },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Observaciones' }));
    expect(screen.getByLabelText('Observación: Plano A01 / Rótulo: Dirección')).toHaveValue('Falta dirección');
  });

  test('blocks save while a box is empty and saves linked observations when all are filled', async () => {
    const { onSave } = renderMatrix();
    const saveButton = screen.getByRole('button', { name: /Guardar/ });
    expect(saveButton).toBeDisabled();
    expect(screen.getByText('Añada la observación de cada ítem marcado como No cumple (faltan 2)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /FINALIZAR REVISIÓN/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Observaciones (2)' }));
    fireEvent.change(screen.getByLabelText('Observación: Plano A01 / Rótulo: Dirección'), { target: { value: 'Corregir dirección' } });
    expect(saveButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Observación: Plantas, cortes y fachadas a la misma escala'), { target: { value: 'Escalas distintas' } });
    expect(saveButton).toBeEnabled();

    fireEvent.submit(saveButton.closest('form'));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.observations[1]).toEqual([expect.objectContaining({ text: 'Corregir dirección', criterionId: DIRECCION })]);
    expect(saved.verificationObservations['verification-1']).toEqual(['Escalas distintas']);
  });

  test('a cell that stops being No cumple removes its box and keeps its observation', () => {
    renderMatrix({
      savedReview: {
        cells: { 1: { [DIRECCION]: 'no_cumple', [FIRMAS]: 'cumple' } },
        observations: { 1: [{ id: 'n1', text: 'Falta dirección', criterionId: DIRECCION }] },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'A01, Dirección: No cumple' }));
    fireEvent.click(screen.getByRole('button', { name: 'Observaciones' }));
    expect(screen.queryByLabelText('Observación: Plano A01 / Rótulo: Dirección')).toBeNull();
    const panel = screen.getByRole('complementary', { name: 'Observaciones de ítems No cumple' });
    expect(panel).toHaveTextContent('Otras observaciones');
    expect(panel).toHaveTextContent('A01: Falta dirección');
  });

  test('read-only mode shows boxes read-only without the save restriction', () => {
    renderMatrix({ readOnly: true });
    expect(screen.queryByRole('button', { name: /Guardar/ })).toBeNull();
    expect(screen.queryByText(/Añada la observación/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Observaciones' }));
    const box = screen.getByLabelText('Observación: Plano A01 / Rótulo: Dirección');
    expect(box).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Eliminar observación' })).toBeNull();
  });
});

describe('blueprintReviewStatus', () => {
  // Same ids as the component: band-{band}-criterion-{index}, bands of 5/5/1/7/5/3 criteria.
  const CRITERIA = [5, 5, 1, 7, 5, 3].flatMap((size, band) => Array.from({ length: size }, (_, index) => ({ id: `band-${band}-criterion-${index}` })));
  const all = (state) => Object.fromEntries(CRITERIA.map((criterion) => [criterion.id, state]));
  test('CUMPLE when every criterion is Cumple or No aplica', () => {
    const cells = { ...all('cumple'), [CRITERIA[0].id]: 'no_aplica' };
    expect(blueprintReviewStatus({ cells: { 7: cells } }, 7)).toBe('CUMPLE');
  });
  test('NO_CUMPLE when any criterion is No cumple, even with others pending', () => {
    expect(blueprintReviewStatus({ cells: { 7: { [CRITERIA[3].id]: 'no_cumple' } } }, 7)).toBe('NO_CUMPLE');
  });
  test('PENDIENTE while any criterion is unmarked', () => {
    const cells = { ...all('cumple'), [CRITERIA[5].id]: undefined };
    expect(blueprintReviewStatus({ cells: { 7: cells } }, 7)).toBe('PENDIENTE');
    expect(blueprintReviewStatus({}, 7)).toBe('PENDIENTE');
  });
});

describe('blueprintReviewObservationLines', () => {
  test('builds the Observaciones box lines in display order', () => {
    const lines = blueprintReviewObservationLines({
      observations: { 1: [{ id: 'n1', text: 'Direccion erronea', criterionId: DIRECCION }] },
      generalObservations: [{ id: 'g1', text: 'Revisar firmas', criterionId: 'band-0-criterion-1' }],
    }, [{ id: 1, id_public: 'A01' }]);
    expect(lines).toEqual(['A01: Direccion erronea', 'General · Firmas: Revisar firmas']);
  });

  test('returns no lines for an empty review', () => {
    expect(blueprintReviewObservationLines(null, [{ id: 1, id_public: 'A01' }])).toEqual([]);
  });
});

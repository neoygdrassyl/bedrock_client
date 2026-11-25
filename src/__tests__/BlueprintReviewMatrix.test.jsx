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

describe('BlueprintReviewMatrix retired verifications (verification-4 espacio público, verification-6 FUN/valla)', () => {
  const ESPACIO_PUBLICO = 'El proyecto tiene diseñado el espacio público';
  const FUN_VALLA = 'La solicitud señalada en el FUN y la valla corresponden con lo revisado';
  const allCells = Object.fromEntries([5, 5, 1, 7, 5, 3].flatMap((size, band) => Array.from({ length: size }, (_, index) => [`band-${band}-criterion-${index}`, 'cumple'])));
  const activeIds = [0, 1, 2, 3, 5, 7].map((index) => `verification-${index}`);

  test('is not rendered and the remaining items keep their ids', () => {
    renderMatrix({ savedReview: { verifications: { 'verification-5': 'cumple' } } });
    expect(screen.queryByText(ESPACIO_PUBLICO)).toBeNull();
    expect(screen.queryByText(FUN_VALLA)).toBeNull();
    // verification-5 is still the "suma del cuadro de áreas" item: its stored answer shows as pressed.
    const row = screen.getByText('La suma del cuadro de áreas es correcta por cada actuación urbanística solicitada').parentElement;
    expect(row.querySelector('button[aria-pressed="true"]')).toHaveTextContent('Cumple');
    expect(screen.getAllByRole('button', { name: 'No aplica' })).toHaveLength(6);
  });

  test('a stored No cumple on the removed items does not block save or finalize, and round-trips untouched', async () => {
    const onFinalize = vi.fn(() => Promise.resolve());
    const { onSave } = renderMatrix({
      onFinalize,
      savedReview: {
        cells: { 1: allCells, 2: allCells },
        verifications: { ...Object.fromEntries(activeIds.map((id) => [id, 'cumple'])), 'verification-4': 'no_cumple', 'verification-6': 'no_cumple' },
        verificationObservations: { 'verification-4': ['Nota antigua'], 'verification-5': ['Nota vigente'], 'verification-6': ['Nota jurídica'] },
      },
    });
    expect(screen.queryByText(/Añada la observación/)).toBeNull();
    const finalize = screen.getByRole('button', { name: /FINALIZAR REVISIÓN/ });
    expect(finalize).toBeEnabled();
    expect(screen.getByPlaceholderText(/aparecerán aquí/).value).not.toContain('Nota antigua');
    expect(screen.getByPlaceholderText(/aparecerán aquí/).value).not.toContain('Nota jurídica');

    fireEvent.click(finalize);
    await vi.waitFor(() => expect(onFinalize).toHaveBeenCalledTimes(1));
    fireEvent.submit(screen.getByRole('button', { name: /Guardar/ }).closest('form'));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.verifications['verification-4']).toBe('no_cumple');
    expect(saved.verifications['verification-5']).toBe('cumple');
    expect(saved.verifications['verification-6']).toBe('no_cumple');
    expect(saved.verifications['verification-7']).toBe('cumple');
    expect(saved.verificationObservations).toEqual({ 'verification-4': ['Nota antigua'], 'verification-5': ['Nota vigente'], 'verification-6': ['Nota jurídica'] });
  });

  test('finalize stays disabled while an active verification is pending', () => {
    renderMatrix({
      savedReview: {
        cells: { 1: allCells, 2: allCells },
        verifications: Object.fromEntries(activeIds.filter((id) => id !== 'verification-5').map((id) => [id, 'cumple'])),
      },
    });
    expect(screen.getByRole('button', { name: /FINALIZAR REVISIÓN/ })).toBeDisabled();
  });

  test('observation lines skip notes stored on the removed items', () => {
    const lines = blueprintReviewObservationLines({
      verificationObservations: { 'verification-4': ['Nota antigua'], 'verification-5': ['Nota vigente'], 'verification-6': ['Nota jurídica'] },
    }, []);
    expect(lines).toEqual(['La suma del cuadro de áreas es correcta por cada actuación urbanística solicitada: Nota vigente']);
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

/**
 * Legal module "5.2. Profesionales responsables": no edit column, the inline selects, and the missing-data note.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import { fetchPostgraduateEligibility } from '../../api/registryPostgraduateEligibility';
import ProfessionalDataGrid from './ProfessionalDataGrid';
import { MISSING_CELL_HINT, MISSING_DATA_NOTE } from './professionalMissingData';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));
vi.mock('../../api/registryPostgraduateEligibility', async (importOriginal) => ({ ...(await importOriginal()), fetchPostgraduateEligibility: vi.fn() }));

const COMPLETE = {
  id: 52, name: 'JUAN', surname: 'PEREZ', role: 'INGENIERO CIVIL GEOTECNISTA', registration: 'A1', registration_date: '2010-01-01',
  registration_certificate_id: 'CV-1', registration_certificate_date: '2026-10-01', registration_certificate_status: 'HABILITADO',
  expirience: 72, postgraduate_applicable: false, active: true,
};
// state 5: in process; date after the certificate autofill policy.
const expediente = (rows) => ({ id: 1, date: '2026-11-12', state: 5, fun_52s: rows, fun_6s: [], fun_clocks: [] });
const renderGrid = (rows) => render(<ProfessionalDataGrid currentItem={expediente(rows)} currentVersion={1} requestUpdate={vi.fn().mockResolvedValue(null)} />);
const note = () => document.querySelector('[data-missing-data-note]');
const rowOf = (name) => screen.getByText(name).closest('tr');

describe('ProfessionalDataGrid table', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset().mockResolvedValue({ data: 'OK' });
    fetchLatestValidityCertificates.mockReset().mockResolvedValue({});
    fetchPostgraduateEligibility.mockReset().mockResolvedValue({ mode: 'automatic', entries: {} });
  });

  test('has no ACCIÓN column and no edit button', async () => {
    renderGrid([COMPLETE]);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    expect(screen.queryByRole('columnheader', { name: /Acción/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull();
    expect(screen.queryByText('Solo lectura')).toBeNull();
  });

  test('the missing-data note is hidden when every row is complete', async () => {
    renderGrid([COMPLETE]);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    expect(note()).toBeNull();
    expect(document.querySelector('[data-missing="true"]')).toBeNull();
  });

  test('the note lists the missing items per row and the cells are marked', async () => {
    fetchLatestValidityCertificates.mockResolvedValue({ 54: { code: 'CVAD-9', issueDate: '2026-10-05' } });
    fetchPostgraduateEligibility.mockResolvedValue({
      mode: 'automatic',
      entries: { 55: { applies: true, roleCode: 'GEOTEC', degrees: [{ typeLabel: 'MAESTRÍA', name: 'Maestría en Geotecnia', areaLabel: 'Geotecnia', foreign: false, qualifies: true }], unvalidated: [], otherAreas: 0 } },
    });
    renderGrid([
      COMPLETE,
      { ...COMPLETE, id: 53, name: 'ANA', surname: 'RUIZ', registration: '', registration_date: null, registration_certificate_id: null, registration_certificate_date: null, expirience: null },
      // The certificate comes from BD PROFESIONALES: not missing.
      { ...COMPLETE, id: 54, name: 'LUIS', surname: 'GOMEZ', registration_certificate_id: null, registration_certificate_date: null },
      // POSTGRADO applies: the experience is not asked for.
      { ...COMPLETE, id: 55, name: 'EVA', surname: 'DIAZ', expirience: null },
      // A role without required experience does not ask for it.
      { ...COMPLETE, id: 56, name: 'PIA', surname: 'SOTO', role: 'ARQUITECTO PROYECTISTA', expirience: null },
    ]);
    await waitFor(() => expect(note()).not.toBeNull());
    await waitFor(() => expect(within(rowOf('LUIS GOMEZ')).getByText('CVAD-9')).toBeInTheDocument());
    await waitFor(() => expect(within(rowOf('EVA DIAZ')).getByText('APORTÓ')).toBeInTheDocument());
    // Collapsed by default: only the header, with how many professionals.
    const toggle = within(note()).getByRole('button', { name: /Información faltante \(1 profesional\)/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(note()).not.toHaveTextContent(MISSING_DATA_NOTE);
    expect(within(note()).queryAllByRole('listitem')).toHaveLength(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(note()).toHaveTextContent(MISSING_DATA_NOTE);
    expect(within(note()).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'INGENIERO CIVIL GEOTECNISTA — ANA RUIZ: matrícula, fecha de matrícula, certificado de vigencia, experiencia específica',
    ]);
    const marked = within(rowOf('ANA RUIZ')).getAllByTitle(MISSING_CELL_HINT);
    expect(marked).toHaveLength(5);
    expect(marked.every((cell) => cell.textContent === 'Sin registro')).toBe(true);
    expect(within(rowOf('LUIS GOMEZ')).queryAllByTitle(MISSING_CELL_HINT)).toHaveLength(0);
    expect(within(rowOf('EVA DIAZ')).queryAllByTitle(MISSING_CELL_HINT)).toHaveLength(0);
    expect(within(rowOf('PIA SOTO')).queryAllByTitle(MISSING_CELL_HINT)).toHaveLength(0);
    fireEvent.click(toggle);
    expect(within(note()).queryAllByRole('listitem')).toHaveLength(0);
  });

  test('the inline selects still save', async () => {
    renderGrid([COMPLETE]);
    fireEvent.change(screen.getByRole('combobox', { name: 'Estado certificado — JUAN' }), { target: { value: 'INHABILITADO' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
    expect(FUNService.update_52.mock.calls[0][1].get('registration_certificate_status')).toBe('INHABILITADO');
    fireEvent.change(screen.getByRole('combobox', { name: 'PLANOS — JUAN' }), { target: { value: '1' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(2));
    expect(FUNService.update_52.mock.calls[1][1].get('signature_original_plans')).toBe('1');
  });
});

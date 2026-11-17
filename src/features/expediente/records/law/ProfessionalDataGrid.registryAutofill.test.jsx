import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import ProfessionalDataGrid from './ProfessionalDataGrid';
import { REGISTRY_VALIDITY_AUTOFILL_SINCE, registryAutofillApplies } from './registryValidityAutofill';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));
vi.mock('../../api/registryPostgraduateEligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPostgraduateEligibility: vi.fn().mockResolvedValue({ mode: 'automatic', entries: {} }),
}));

const professional = {
  id: 52,
  name: 'JUAN',
  surname: 'PEREZ',
  role: 'DIRECTOR DE LA CONSTRUCCION',
  registration_certificate_id: null,
  registration_certificate_date: null,
  registration_certificate_status: null,
  active: true,
};
const REGISTRY = { 52: { code: 'CVAD-2026-1', issueDate: '2026-10-01' } };
// Radication (fun_0.date) and legal filing (state 5 clock) dates of a new and a historic expediente.
const NEW_FILING = { radication: '2026-11-12', legalFiling: '2026-11-20' };
const HISTORIC_FILING = { radication: '2026-02-20', legalFiling: '2026-03-01' };

const expediente = ({ radication, legalFiling }, rows = [professional]) => ({
  id: 1,
  date: radication,
  fun_52s: rows,
  fun_6s: [],
  fun_clocks: legalFiling ? [{ state: '5', version: 1, date_start: legalFiling }] : [],
});
const renderGrid = (filing, rows, requestUpdate = vi.fn().mockResolvedValue(null)) => render(
  <ProfessionalDataGrid currentItem={expediente(filing, rows)} currentVersion={1} requestUpdate={requestUpdate} />,
);
const row = () => screen.getAllByRole('row')[2];
const cells = () => within(row()).getAllByRole('cell');
// Columns: 7 base columns, then ID, FECHA, CUMPLE, ESTADO.
const certificateCells = () => ({ id: cells()[7], date: cells()[8], complies: cells()[9] });

describe('ProfessionalDataGrid BD PROFESIONALES validity autofill', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset();
    fetchLatestValidityCertificates.mockReset().mockResolvedValue(REGISTRY);
  });

  test('the policy applies from its start date only; a missing or bad radication date never applies', () => {
    expect(registryAutofillApplies(null)).toBe(false);
    expect(registryAutofillApplies(undefined)).toBe(false);
    expect(registryAutofillApplies('')).toBe(false);
    expect(registryAutofillApplies(REGISTRY_VALIDITY_AUTOFILL_SINCE)).toBe(true);
    expect(registryAutofillApplies(`${REGISTRY_VALIDITY_AUTOFILL_SINCE}T05:00:00.000Z`)).toBe(true);
    expect(registryAutofillApplies('2026-11-09')).toBe(false);
    expect(registryAutofillApplies('fecha')).toBe(false);
  });

  test('a new filing shows the most recent registry certificate with its marker', async () => {
    renderGrid(NEW_FILING);
    await waitFor(() => expect(certificateCells().id).toHaveTextContent('CVAD-2026-1'));
    expect(fetchLatestValidityCertificates).toHaveBeenCalledTimes(1);
    expect(fetchLatestValidityCertificates.mock.calls[0][0]).toEqual(['52']);
    expect(certificateCells().id).toHaveTextContent('BD PROFESIONALES');
    expect(certificateCells().date).toHaveTextContent('2026-10-01');
    expect(certificateCells().complies).toHaveTextContent('Sí');
  });

  test('a historic filing is untouched and the registry is not asked', async () => {
    renderGrid(HISTORIC_FILING);
    await Promise.resolve();
    expect(fetchLatestValidityCertificates).not.toHaveBeenCalled();
    expect(certificateCells().id).toHaveTextContent('Sin registro');
    expect(certificateCells().complies).toHaveTextContent('Pendiente');
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
  });

  test("the row's own certificate wins over the registry", async () => {
    renderGrid(NEW_FILING, [{ ...professional, registration_certificate_id: 'PROPIO-9', registration_certificate_date: '2026-09-01' }]);
    await waitFor(() => expect(fetchLatestValidityCertificates).toHaveBeenCalled());
    await Promise.resolve();
    expect(certificateCells().id).toHaveTextContent('PROPIO-9');
    expect(certificateCells().date).toHaveTextContent('2026-09-01');
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
  });

  test('an expired registry certificate is shown with CUMPLE = No', async () => {
    fetchLatestValidityCertificates.mockResolvedValue({ 52: { code: 'CVAD-OLD', issueDate: '2026-01-15' } });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(certificateCells().id).toHaveTextContent('CVAD-OLD'));
    expect(certificateCells().complies).toHaveTextContent('No');
  });

  test('a failed registry request leaves the grid as it always was', async () => {
    fetchLatestValidityCertificates.mockResolvedValue({});
    renderGrid(NEW_FILING);
    await waitFor(() => expect(fetchLatestValidityCertificates).toHaveBeenCalled());
    await Promise.resolve();
    expect(certificateCells().id).toHaveTextContent('Sin registro');
    expect(certificateCells().complies).toHaveTextContent('Pendiente');
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
  });

  test('saving the ESTADO keeps the shown registry certificate as the row own values', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(certificateCells().id).toHaveTextContent('CVAD-2026-1'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Estado certificado — JUAN' }), { target: { value: 'HABILITADO' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalled());
    const data = FUNService.update_52.mock.calls[0][1];
    expect(data.get('registration_certificate_status')).toBe('HABILITADO');
    expect(data.get('registration_certificate_id')).toBe('CVAD-2026-1');
    expect(data.get('registration_certificate_date')).toBe('2026-10-01');
  });

  test('a historic expediente without a legal filing clock is not autofilled', async () => {
    renderGrid({ radication: HISTORIC_FILING.radication, legalFiling: null });
    await Promise.resolve();
    expect(fetchLatestValidityCertificates).not.toHaveBeenCalled();
    expect(certificateCells().id).toHaveTextContent('Sin registro');
  });

  test('an expediente without a radication date is not autofilled', async () => {
    renderGrid({ radication: null, legalFiling: NEW_FILING.legalFiling });
    await Promise.resolve();
    expect(fetchLatestValidityCertificates).not.toHaveBeenCalled();
  });

  test('a new expediente without a legal filing clock yet is autofilled; CUMPLE stays pending', async () => {
    renderGrid({ radication: NEW_FILING.radication, legalFiling: null });
    await waitFor(() => expect(certificateCells().id).toHaveTextContent('CVAD-2026-1'));
    expect(certificateCells().date).toHaveTextContent('2026-10-01');
    expect(certificateCells().complies).toHaveTextContent('Pendiente');
  });

  test('saving another inline field does not persist the registry certificate', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(certificateCells().id).toHaveTextContent('CVAD-2026-1'));
    fireEvent.change(screen.getByRole('combobox', { name: 'FUN — JUAN' }), { target: { value: '1' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalled());
    const data = FUNService.update_52.mock.calls[0][1];
    expect(data.get('signature_original_fun')).toBe('1');
    expect(data.get('registration_certificate_id')).toBe('');
    expect(data.get('registration_certificate_date')).toBe('');
  });

  test('saving a historic row sends its own (empty) certificate values', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(HISTORIC_FILING);
    fireEvent.change(screen.getByRole('combobox', { name: 'Estado certificado — JUAN' }), { target: { value: 'HABILITADO' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalled());
    const data = FUNService.update_52.mock.calls[0][1];
    expect(data.get('registration_certificate_id')).toBe('');
    expect(data.get('registration_certificate_date')).toBe('');
  });

  test('the edit form opens with the shown registry certificate', async () => {
    renderGrid(NEW_FILING);
    await waitFor(() => expect(certificateCells().id).toHaveTextContent('CVAD-2026-1'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
    expect(screen.getByLabelText('ID certificado vigencia')).toHaveValue('CVAD-2026-1');
    expect(screen.getByLabelText('Fecha certificado vigencia')).toHaveValue('2026-10-01');
  });
});

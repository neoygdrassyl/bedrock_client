/**
 * Legal module "Editar profesional": the form has no ESTADO, so a changed validity certificate is sent without one and
 * the server sets it back to Pendiente (the form warns when the row had an ESTADO); an unchanged one is not sent.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import ProfessionalDataGrid, { CERTIFICATE_STATUS_RESET_NOTE } from './ProfessionalDataGrid';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn(), create_fun52: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));
vi.mock('../../api/registryPostgraduateEligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPostgraduateEligibility: vi.fn().mockResolvedValue({ mode: 'automatic', entries: {} }),
}));

const PROFESSIONAL = {
  id: 52, name: 'JUAN', surname: 'PEREZ', role: 'DIRECTOR DE LA CONSTRUCCION', active: true,
  registration_certificate_id: 'CV-OLD', registration_certificate_date: '2026-03-01', registration_certificate_status: 'HABILITADO',
};
// A historic filing: no BD PROFESIONALES autofill, the form opens with the row's own certificate.
const expediente = (rows) => ({ id: 1, date: '2026-02-20', fun_52s: rows, fun_6s: [], fun_clocks: [] });

function openModal(row = PROFESSIONAL) {
  render(<ProfessionalDataGrid currentItem={expediente([row])} currentVersion={1} requestUpdate={vi.fn().mockResolvedValue(null)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
}

async function saveModal() {
  fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
  await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
  return FUNService.update_52.mock.calls[0][1];
}

const certificateId = () => screen.getByLabelText('ID certificado vigencia');
const certificateDate = () => screen.getByLabelText('Fecha certificado vigencia');

describe('ProfessionalDataGrid edit form, certificate ESTADO', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset().mockResolvedValue({ data: 'OK' });
    fetchLatestValidityCertificates.mockReset().mockResolvedValue({});
  });

  test('the form has no ESTADO field', () => {
    openModal();
    expect(screen.queryByLabelText('Estado certificado vigencia')).toBeNull();
  });

  test('a changed certificate sends ID and date without a status and warns it goes back to Pendiente', async () => {
    openModal();
    expect(screen.queryByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeNull();
    fireEvent.change(certificateId(), { target: { value: 'CV-NEW' } });
    expect(screen.getByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeInTheDocument();
    expect(screen.getByText(CERTIFICATE_STATUS_RESET_NOTE).closest('[aria-live="polite"]')).not.toBeNull();
    const payload = await saveModal();
    expect([...payload.keys()].sort()).toEqual(['registration_certificate_date', 'registration_certificate_id']);
    expect(payload.get('registration_certificate_id')).toBe('CV-NEW');
    expect(payload.get('registration_certificate_date')).toBe('2026-03-01');
  });

  test('a changed date counts as a changed certificate', async () => {
    openModal();
    fireEvent.change(certificateDate(), { target: { value: '2026-04-01' } });
    const payload = await saveModal();
    expect(payload.get('registration_certificate_date')).toBe('2026-04-01');
    expect(payload.has('registration_certificate_status')).toBe(false);
  });

  test('an unchanged certificate is not sent', async () => {
    openModal();
    fireEvent.change(screen.getByLabelText('Años'), { target: { value: '9' } });
    const payload = await saveModal();
    expect([...payload.keys()]).toEqual(['expirience', 'expirience_specific']);
  });

  test('a row still Pendiente shows no note when its certificate changes', async () => {
    openModal({ ...PROFESSIONAL, registration_certificate_status: null });
    fireEvent.change(certificateId(), { target: { value: 'CV-NEW' } });
    expect(screen.queryByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeNull();
    const payload = await saveModal();
    expect(payload.has('registration_certificate_status')).toBe(false);
  });
});

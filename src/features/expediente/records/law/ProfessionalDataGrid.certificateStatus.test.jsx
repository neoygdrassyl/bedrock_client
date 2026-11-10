/**
 * Legal module "Editar profesional": a changed validity certificate sends no ESTADO unless one is chosen in the form,
 * so the server sets it back to Pendiente; an unchanged certificate keeps sending the ESTADO as before.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import ProfessionalDataGrid, { CERTIFICATE_STATUS_RESET_NOTE } from './ProfessionalDataGrid';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn(), create_fun52: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));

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
const statusSelect = () => screen.getByLabelText('Estado certificado vigencia');

describe('ProfessionalDataGrid edit form, certificate ESTADO', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset().mockResolvedValue({ data: 'OK' });
    fetchLatestValidityCertificates.mockReset().mockResolvedValue({});
  });

  test('a changed certificate with an untouched ESTADO sends no status and warns it goes back to Pendiente', async () => {
    openModal();
    expect(statusSelect()).toHaveValue('HABILITADO');
    expect(screen.queryByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeNull();

    fireEvent.change(certificateId(), { target: { value: 'CV-NEW' } });
    expect(screen.getByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeInTheDocument();
    expect(screen.getByText(CERTIFICATE_STATUS_RESET_NOTE).closest('[aria-live="polite"]')).not.toBeNull();

    const payload = await saveModal();
    expect(payload.get('registration_certificate_id')).toBe('CV-NEW');
    expect(payload.get('registration_certificate_date')).toBe('2026-03-01');
    expect(payload.has('registration_certificate_status')).toBe(false);
  });

  test('a changed date counts as a changed certificate', async () => {
    openModal();
    fireEvent.change(certificateDate(), { target: { value: '2026-10-01' } });
    const payload = await saveModal();
    expect(payload.has('registration_certificate_status')).toBe(false);
  });

  test('a changed certificate with an ESTADO chosen in the form sends that ESTADO, without the note', async () => {
    openModal();
    fireEvent.change(certificateId(), { target: { value: 'CV-NEW' } });
    fireEvent.change(statusSelect(), { target: { value: 'INHABILITADO' } });
    expect(screen.queryByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeNull();

    const payload = await saveModal();
    expect(payload.get('registration_certificate_id')).toBe('CV-NEW');
    expect(payload.get('registration_certificate_status')).toBe('INHABILITADO');
  });

  test('an unchanged certificate keeps sending the ESTADO as before', async () => {
    openModal();
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001234567' } });
    expect(screen.queryByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeNull();

    const payload = await saveModal();
    expect(payload.get('registration_certificate_id')).toBe('CV-OLD');
    expect(payload.get('registration_certificate_status')).toBe('HABILITADO');
  });

  test('a row still Pendiente shows no note when its certificate changes', async () => {
    openModal({ ...PROFESSIONAL, registration_certificate_status: null });
    fireEvent.change(certificateId(), { target: { value: 'CV-NEW' } });
    expect(screen.queryByText(CERTIFICATE_STATUS_RESET_NOTE)).toBeNull();
    const payload = await saveModal();
    expect(payload.has('registration_certificate_status')).toBe(false);
  });
});

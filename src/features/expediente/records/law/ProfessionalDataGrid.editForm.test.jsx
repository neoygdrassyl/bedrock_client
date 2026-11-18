/**
 * Legal module "Editar profesional": only Nombre, Apellido, Actúa en calidad de (read only), the validity certificate
 * and the specific experience in the role (years and months, as FUN 5.2.9); only changed editable fields are sent.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import ProfessionalDataGrid from './ProfessionalDataGrid';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn(), create_fun52: vi.fn(), consult_Profesional: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));
vi.mock('../../api/registryPostgraduateEligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPostgraduateEligibility: vi.fn().mockResolvedValue({ mode: 'automatic', entries: {} }),
}));

const PROFESSIONAL = {
  id: 52, name: 'JUAN', surname: 'PEREZ', role: 'DIRECTOR DE LA CONSTRUCCION', id_number: '13439751', number: '3001112233',
  email: 'juan@test.com', registration: 'A123', registration_date: '2010-05-04', active: true, expirience: 30,
  expirience_specific: true, registration_certificate_id: 'CV-OLD', registration_certificate_date: '2026-03-01',
  registration_certificate_status: 'HABILITADO', postgraduate_applicable: false,
};
const expediente = (rows) => ({ id: 1, date: '2026-02-20', state: 100, fun_52s: rows, fun_6s: [], fun_clocks: [] });
const requestUpdate = vi.fn().mockResolvedValue(null);

function openModal(row = PROFESSIONAL) {
  render(<ProfessionalDataGrid currentItem={expediente([row])} currentVersion={1} requestUpdate={requestUpdate} />);
  fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
  return screen.getByRole('form', { name: 'Editar profesional' });
}
const years = () => screen.getByLabelText('Años');
const months = () => screen.getByLabelText('Meses');
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
async function saved() {
  save();
  await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
  return FUNService.update_52.mock.calls[0][1];
}

describe('ProfessionalDataGrid "Editar profesional"', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset().mockResolvedValue({ data: 'OK' });
    fetchLatestValidityCertificates.mockReset().mockResolvedValue({});
    requestUpdate.mockClear();
  });

  test('shows only the six fields, in order, with Actúa en calidad de read only', () => {
    const form = openModal();
    const labels = Array.from(form.querySelectorAll('label, legend')).map((node) => node.textContent.trim());
    expect(labels).toEqual(['Nombre *', 'Apellido', 'Actúa en calidad de', 'ID certificado vigencia', 'Fecha certificado vigencia', 'Experiencia específica en el rol']);
    const role = screen.getByLabelText('Actúa en calidad de');
    expect(role).toHaveValue('DIRECTOR DE LA CONSTRUCCION');
    expect(role).toHaveAttribute('readonly');
    expect(within(form).getAllByRole('textbox').filter((input) => !input.readOnly)).toHaveLength(5);
    ['Buscar profesional existente', 'CC/NIT', 'Teléfono', 'Correo', 'Matrícula', 'Fecha de matrícula',
      'Experiencia requerida (meses)', 'Estudios de postgrado', 'Supervisión técnica', 'Sanciones', 'Profesional activo',
      'Estado certificado vigencia', 'Firma original FUN', 'Cédula'].forEach((label) => {
      expect(within(form).queryByLabelText(label)).toBeNull();
      expect(within(form).queryByText(label)).toBeNull();
    });
    expect(within(form).queryByRole('button', { name: 'Buscar' })).toBeNull();
  });

  test('loads the stored months as years and months (30 -> 2 años 6 meses)', () => {
    openModal();
    expect(years()).toHaveValue('2');
    expect(months()).toHaveValue('6');
  });

  test('loads an empty 5.2.9 as empty inputs', () => {
    openModal({ ...PROFESSIONAL, expirience: null, expirience_specific: false });
    expect(years()).toHaveValue('');
    expect(months()).toHaveValue('');
  });

  test('sends only the changed editable fields, with years and months as months', async () => {
    openModal();
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: ' JUAN CARLOS ' } });
    fireEvent.change(years(), { target: { value: '3' } });
    fireEvent.change(months(), { target: { value: '1' } });
    const payload = await saved();
    expect(Object.fromEntries(payload.entries())).toEqual({ name: 'JUAN CARLOS', expirience: '37', expirience_specific: 'true' });
    ['role', 'id_number', 'number', 'email', 'registration', 'registration_date', 'postgraduate_applicable',
      'registration_certificate_status', 'active', 'docs', 'sanction', 'supervision'].forEach((field) => expect(payload.has(field)).toBe(false));
    expect(requestUpdate).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Editar profesional' })).toBeNull());
  });

  test('an unchanged experience resent the same is not sent; nothing changed closes without a request', async () => {
    openModal();
    fireEvent.change(years(), { target: { value: '2' } });
    save();
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Editar profesional' })).toBeNull());
    expect(FUNService.update_52).not.toHaveBeenCalled();
  });

  test('clearing the experience stops it counting as specific, as FUN 5.2.9 does', async () => {
    openModal();
    fireEvent.change(years(), { target: { value: '' } });
    fireEvent.change(months(), { target: { value: '' } });
    const payload = await saved();
    expect(Object.fromEntries(payload.entries())).toEqual({ expirience_specific: 'false' });
  });

  test('the experience follows FUN 5.2.9 validation, including the general experience since 5.2.7', async () => {
    openModal();
    fireEvent.change(months(), { target: { value: '12' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Los meses deben ser un número entero entre 0 y 11.');
    fireEvent.change(months(), { target: { value: '0' } });
    fireEvent.change(years(), { target: { value: '40' } });
    save();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/no puede superar la experiencia general/));
    expect(FUNService.update_52).not.toHaveBeenCalled();
  });

  test('the name is required', async () => {
    openModal();
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: '  ' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Editar profesional' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El nombre es obligatorio.');
    expect(FUNService.update_52).not.toHaveBeenCalled();
  });

  test('shows the server message of a refused save and keeps the form open', async () => {
    FUNService.update_52.mockRejectedValue({ response: { status: 400, data: { message: 'El campo name supera la longitud máxima permitida.' } } });
    openModal();
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'GOMEZ' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('El campo name supera la longitud máxima permitida.');
    expect(screen.getByRole('form', { name: 'Editar profesional' })).toBeInTheDocument();
  });

  test('without a server message the generic text is shown', async () => {
    FUNService.update_52.mockRejectedValue(new Error('Network Error'));
    openModal();
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'GOMEZ' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible guardar el profesional.');
  });
});

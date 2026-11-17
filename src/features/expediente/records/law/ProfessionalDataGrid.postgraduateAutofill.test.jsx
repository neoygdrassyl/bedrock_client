import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchPostgraduateEligibility } from '../../api/registryPostgraduateEligibility';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import ProfessionalDataGrid from './ProfessionalDataGrid';
import { getExperienceStatus } from './ProfessionalVerificationGrid';
import { registryPostgraduateFor } from './registryPostgraduateAutofill';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));
vi.mock('../../api/registryPostgraduateEligibility', () => ({ fetchPostgraduateEligibility: vi.fn() }));

// A geotecnista with one year of experience: short of the five the role requires.
const professional = {
  id: 52,
  name: 'JUAN',
  surname: 'PEREZ',
  role: 'INGENIERO CIVIL GEOTECNISTA',
  expirience: 12,
  postgraduate: 0,
  postgraduate_applicable: false,
  registration_certificate_status: 'HABILITADO',
  active: true,
};
const DEGREE = {
  type: 'MAESTRIA', typeLabel: 'MAESTRÍA', area: 'GEOTECNIA', areaLabel: 'Geotecnia', name: 'Maestría en Geotecnia',
  foreign: false, validated: null, qualifies: true,
};
const UNVALIDATED = { ...DEGREE, name: 'Master in Soil Mechanics', foreign: true, validated: false, qualifies: false };
const APPLIES = { 52: { applies: true, roleCode: 'GEOTEC', degrees: [DEGREE], unvalidated: [] } };
const NEW_FILING = '2026-11-12';
const HISTORIC_FILING = '2026-02-20';

const expediente = (date, rows = [professional]) => ({ id: 1, date, fun_52s: rows, fun_6s: [], fun_clocks: [] });
const renderGrid = (date, rows) => render(
  <ProfessionalDataGrid currentItem={expediente(date, rows)} currentVersion={1} requestUpdate={vi.fn().mockResolvedValue(null)} />,
);
const cells = () => within(screen.getAllByRole('row')[2]).getAllByRole('cell');
// Columns: 7 base, 4 certificate, then REQUERIDA, ACREDITADA, POSTGRADO, ESTADO and "Se reconoce calidad".
const experienceCells = () => ({ postgraduate: cells()[13], status: cells()[14], quality: cells()[15] });
const postgraduateSelect = () => screen.getByRole('combobox', { name: 'Postgrado — JUAN' });

describe('ProfessionalDataGrid BD PROFESIONALES postgraduate autofill', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset();
    fetchLatestValidityCertificates.mockReset().mockResolvedValue({});
    fetchPostgraduateEligibility.mockReset().mockResolvedValue(APPLIES);
  });

  test('ESTADO already treats POSTGRADO = APLICA as meeting the requirement (the column rule)', () => {
    expect(getExperienceStatus(professional)).toBe('RECHAZADO');
    expect(getExperienceStatus({ ...professional, postgraduate_applicable: true })).toBe('ACEPTADO');
  });

  test('a new filing shows APLICA from the registry, with its marker and degrees, and ESTADO follows it', async () => {
    renderGrid(NEW_FILING);
    await waitFor(() => expect(postgraduateSelect()).toHaveValue('1'));
    expect(fetchPostgraduateEligibility).toHaveBeenCalledTimes(1);
    expect(fetchPostgraduateEligibility.mock.calls[0][0]).toEqual(['52']);
    expect(experienceCells().postgraduate).toHaveTextContent('BD PROFESIONALES');
    expect(postgraduateSelect()).toHaveAttribute('title', expect.stringContaining('MAESTRÍA: Maestría en Geotecnia (área Geotecnia)'));
    expect(experienceCells().status).toHaveTextContent('ACEPTADO');
    expect(experienceCells().quality).toHaveTextContent('SI');
    expect(FUNService.update_52).not.toHaveBeenCalled();
  });

  test('a historic filing is untouched and the registry is not asked', async () => {
    renderGrid(HISTORIC_FILING);
    await Promise.resolve();
    expect(fetchPostgraduateEligibility).not.toHaveBeenCalled();
    expect(postgraduateSelect()).toHaveValue('0');
    expect(experienceCells().status).toHaveTextContent('RECHAZADO');
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
  });

  test('a registry answer that does not apply keeps NO APLICA', async () => {
    fetchPostgraduateEligibility.mockResolvedValue({ 52: { applies: false, roleCode: 'GEOTEC', degrees: [], unvalidated: [] } });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    await Promise.resolve();
    expect(postgraduateSelect()).toHaveValue('0');
    expect(experienceCells().status).toHaveTextContent('RECHAZADO');
  });

  test('a foreign degree not validated keeps NO APLICA and says why', async () => {
    fetchPostgraduateEligibility.mockResolvedValue({ 52: { applies: false, roleCode: 'GEOTEC', degrees: [], unvalidated: [UNVALIDATED] } });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(experienceCells().postgraduate).toHaveTextContent('Extranjero sin convalidar'));
    expect(postgraduateSelect()).toHaveValue('0');
    expect(postgraduateSelect()).toHaveAttribute('title', expect.stringContaining('postgrado extranjero sin convalidar; no habilita el rol'));
    expect(experienceCells().status).toHaveTextContent('RECHAZADO');
  });

  test('an older backend (404: the adapter answers nothing) leaves the grid as it always was', async () => {
    fetchPostgraduateEligibility.mockResolvedValue({});
    renderGrid(NEW_FILING);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    await Promise.resolve();
    expect(postgraduateSelect()).toHaveValue('0');
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
  });

  test('a row already saved as APLICA keeps its own value (no registry marker)', async () => {
    fetchPostgraduateEligibility.mockResolvedValue({ 52: { applies: false, roleCode: 'GEOTEC', degrees: [], unvalidated: [] } });
    renderGrid(NEW_FILING, [{ ...professional, postgraduate_applicable: true }]);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    await Promise.resolve();
    expect(postgraduateSelect()).toHaveValue('1');
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
    expect(registryPostgraduateFor({ ...professional, postgraduate_applicable: 1 }, APPLIES)).toBeNull();
    expect(registryPostgraduateFor({ ...professional, postgraduate_applicable: null, postgraduate: 2 }, APPLIES)).toBeNull();
    expect(registryPostgraduateFor(professional, APPLIES)).toBe(APPLIES[52]);
  });

  test('another inline save sends the row own NO APLICA, never the registry suggestion', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(postgraduateSelect()).toHaveValue('1'));
    fireEvent.change(screen.getByRole('combobox', { name: 'FUN — JUAN' }), { target: { value: '1' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalled());
    const data = FUNService.update_52.mock.calls[0][1];
    expect(data.get('signature_original_fun')).toBe('1');
    expect(data.get('postgraduate_applicable')).toBe('0');
  });

  test('choosing NO APLICA drops the suggestion without sending anything', async () => {
    renderGrid(NEW_FILING);
    await waitFor(() => expect(postgraduateSelect()).toHaveValue('1'));
    fireEvent.change(postgraduateSelect(), { target: { value: '0' } });
    await waitFor(() => expect(postgraduateSelect()).toHaveValue('0'));
    expect(FUNService.update_52).not.toHaveBeenCalled();
    expect(screen.queryByText('BD PROFESIONALES')).toBeNull();
    expect(experienceCells().status).toHaveTextContent('RECHAZADO');
  });

  test('the edit form opens with APLICA from the registry and saving it makes it the row own value', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(postgraduateSelect()).toHaveValue('1'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
    const formSelect = screen.getByLabelText('Estudios de postgrado');
    expect(formSelect).toHaveValue('1');
    expect(screen.getByText(/Tomado de BD PROFESIONALES: MAESTRÍA: Maestría en Geotecnia/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalled());
    expect(FUNService.update_52.mock.calls[0][1].get('postgraduate_applicable')).toBe('1');
  });

  test('the lawyer can still save NO APLICA from the edit form', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(postgraduateSelect()).toHaveValue('1'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
    fireEvent.change(screen.getByLabelText('Estudios de postgrado'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalled());
    expect(FUNService.update_52.mock.calls[0][1].get('postgraduate_applicable')).toBe('0');
  });
});

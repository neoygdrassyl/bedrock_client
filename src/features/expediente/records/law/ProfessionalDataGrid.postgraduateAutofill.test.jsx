import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import FUNService from '../../api/fun.service';
import { fetchPostgraduateEligibility } from '../../api/registryPostgraduateEligibility';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import ProfessionalDataGrid from './ProfessionalDataGrid';
import { getExperienceStatus } from './ProfessionalVerificationGrid';
import { postgraduateAutomaticApplies, postgraduateStateOf } from './registryPostgraduateAutofill';

vi.mock('../../api/fun.service', () => ({ default: { update_52: vi.fn() } }));
vi.mock('../../api/registryValidityCertificates', () => ({ fetchLatestValidityCertificates: vi.fn() }));
vi.mock('../../api/registryPostgraduateEligibility', async (importOriginal) => ({ ...(await importOriginal()), fetchPostgraduateEligibility: vi.fn() }));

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
const automatic = (entries) => ({ mode: 'automatic', entries });
const judged = (extra) => automatic({ 52: { applies: false, roleCode: 'GEOTEC', degrees: [], unvalidated: [], otherAreas: 0, ...extra } });
const APPLIES = judged({ applies: true, degrees: [DEGREE] });
// fun_0.state: 5 is in process, 100 expedited (closed). The radication date no longer decides POSTGRADO.
const NEW_FILING = { date: '2026-11-12', state: 5 };
const HISTORIC_FILING = { date: '2026-11-12', state: 100 };

const expediente = ({ date, state }, rows = [professional]) => ({ id: 1, date, state, fun_52s: rows, fun_6s: [], fun_clocks: [] });
const renderGrid = (filing, rows) => render(
  <ProfessionalDataGrid currentItem={expediente(filing, rows)} currentVersion={1} requestUpdate={vi.fn().mockResolvedValue(null)} />,
);
const cells = () => within(screen.getAllByRole('row')[2]).getAllByRole('cell');
// Columns: 7 base, 4 certificate, then REQUERIDA, ACREDITADA, POSTGRADO, ESTADO and "Se reconoce calidad".
const experienceCells = () => ({ postgraduate: cells()[13], status: cells()[14], quality: cells()[15] });
const badge = () => experienceCells().postgraduate.querySelector('[data-postgraduate-state]');

describe('ProfessionalDataGrid automatic POSTGRADO from BD PROFESIONALES', () => {
  beforeEach(() => {
    FUNService.update_52.mockReset();
    fetchLatestValidityCertificates.mockReset().mockResolvedValue({});
    fetchPostgraduateEligibility.mockReset().mockResolvedValue(APPLIES);
  });

  test('ESTADO treats POSTGRADO = APLICA as meeting the requirement (the column rule)', () => {
    expect(getExperienceStatus(professional)).toBe('RECHAZADO');
    expect(getExperienceStatus({ ...professional, postgraduate_applicable: true })).toBe('ACEPTADO');
  });

  test('POSTGRADO is never an editable control, in the grid or in the edit form', async () => {
    renderGrid(NEW_FILING);
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'APLICA'));
    expect(within(experienceCells().postgraduate).queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('combobox', { name: /Postgrado/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
    expect(screen.queryByLabelText('Estudios de postgrado')).toBeNull();
  });

  test('a new radication shows the registry APLICA with its marker and degrees, and ESTADO follows it', async () => {
    renderGrid(NEW_FILING);
    await waitFor(() => expect(experienceCells().postgraduate).toHaveTextContent('APLICA'));
    expect(experienceCells().postgraduate).not.toHaveTextContent('NO APLICA');
    expect(fetchPostgraduateEligibility.mock.calls[0][0]).toEqual(['52']);
    expect(experienceCells().postgraduate).toHaveTextContent('BD PROFESIONALES');
    expect(badge()).toHaveAttribute('title', 'BD PROFESIONALES: MAESTRÍA: Maestría en Geotecnia (área Geotecnia).');
    expect(experienceCells().status).toHaveTextContent('ACEPTADO');
    expect(experienceCells().quality).toHaveTextContent('SI');
    expect(FUNService.update_52).not.toHaveBeenCalled();
  });

  test('a new radication shows the registry NO APLICA over a stored APLICA', async () => {
    fetchPostgraduateEligibility.mockResolvedValue(judged());
    renderGrid(NEW_FILING, [{ ...professional, postgraduate_applicable: true }]);
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'NO_APLICA'));
    expect(experienceCells().postgraduate).toHaveTextContent('NO APLICA');
    expect(badge()).toHaveAttribute('title', 'Sin postgrados registrados en BD PROFESIONALES que habiliten el rol.');
    expect(experienceCells().status).toHaveTextContent('RECHAZADO');
  });

  test.each([
    ['a foreign degree not validated', judged({ unvalidated: [UNVALIDATED] }), /Postgrado extranjero sin convalidar: MAESTRÍA: Master in Soil Mechanics \(área Geotecnia\)\. No habilita el rol\./],
    ['degrees outside the enabling areas', judged({ otherAreas: 2 }), /no son de un área que habilite el rol/],
    ['no degree at all', judged(), /Sin postgrados registrados/],
  ])('the tooltip says why it does not apply: %s', async (_case, answer, hint) => {
    fetchPostgraduateEligibility.mockResolvedValue(answer);
    renderGrid(NEW_FILING);
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'NO_APLICA'));
    expect(badge().getAttribute('title')).toMatch(hint);
  });

  test('a closed expediente shows its stored value read only and untouched, whatever the registry says', async () => {
    fetchPostgraduateEligibility.mockResolvedValue(judged());
    renderGrid(HISTORIC_FILING, [{ ...professional, postgraduate_applicable: true }]);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    await Promise.resolve();
    expect(badge()).toHaveAttribute('data-postgraduate-state', 'CERRADO');
    expect(badge()).toHaveAttribute('title', 'Expediente cerrado: valor histórico');
    expect(experienceCells().postgraduate).toHaveTextContent('APLICA');
    expect(experienceCells().postgraduate).not.toHaveTextContent('BD PROFESIONALES');
    expect(experienceCells().status).toHaveTextContent('ACEPTADO');
  });

  test('a transient registry failure shows the stored value read only with the hint, never APLICA', async () => {
    fetchPostgraduateEligibility.mockResolvedValue({ mode: 'unavailable', entries: {} });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'SIN_VALIDACION'));
    expect(experienceCells().postgraduate).toHaveTextContent('NO APLICA');
    expect(experienceCells().postgraduate).toHaveTextContent('Sin validación');
    expect(badge().getAttribute('title')).toMatch(/^Sin validación de BD PROFESIONALES/);
    expect(experienceCells().status).toHaveTextContent('RECHAZADO');
    expect(within(experienceCells().postgraduate).queryByRole('combobox')).toBeNull();
  });

  test('a row without a confident link shows the stored value with the hint', async () => {
    fetchPostgraduateEligibility.mockResolvedValue(automatic({ 52: null }));
    renderGrid(NEW_FILING, [{ ...professional, postgraduate_applicable: true }]);
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'SIN_VALIDACION'));
    expect(experienceCells().postgraduate).toHaveTextContent('APLICA');
    expect(badge().getAttribute('title')).toMatch(/vínculo confiable/);
  });

  test('inline saves and the edit form never send postgraduate_applicable', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'APLICA'));
    fireEvent.change(screen.getByRole('combobox', { name: 'FUN — JUAN' }), { target: { value: '1' } });
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
    expect(FUNService.update_52.mock.calls[0][1].has('postgraduate_applicable')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'PÉREZ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
    await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(2));
    expect(FUNService.update_52.mock.calls[1][1].has('postgraduate_applicable')).toBe(false);
  });

  test('state rules: loading keeps the stored value; a role without postgraduate says so', () => {
    expect(postgraduateStateOf(professional, { automatic: true, registry: undefined })).toMatchObject({ applies: false, reason: 'CARGANDO' });
    const architect = { ...professional, role: 'ARQUITECTO PROYECTISTA' };
    expect(postgraduateStateOf(architect, { automatic: true, registry: automatic({ 52: null }) })).toMatchObject({ applies: false, reason: 'ROL_SIN_POSTGRADO', hint: 'El rol no admite postgrado.' });
    const topographer = { ...professional, role: 'INGENIERO TOPOGRAFO Y/O TOPÓGRAFO', postgraduate_applicable: true };
    expect(postgraduateStateOf(topographer, { automatic: true, registry: automatic({ 52: null }) })).toMatchObject({ applies: true, reason: 'ROL_SIN_POSTGRADO' });
    expect(postgraduateStateOf({ ...professional, postgraduate_applicable: null, postgraduate: 1 }, { automatic: false })).toMatchObject({ applies: true, reason: 'CERRADO' });
  });

  describe('a server without the automatic POSTGRADO (the eligibility API answers 404)', () => {
    beforeEach(() => { fetchPostgraduateEligibility.mockResolvedValue({ mode: 'legacy', entries: {} }); });

    test('keeps the legacy editable select and sends the field when it changes', async () => {
      FUNService.update_52.mockResolvedValue({ data: 'OK' });
      renderGrid(NEW_FILING);
      const select = await screen.findByRole('combobox', { name: 'Postgrado — JUAN' });
      expect(select).toHaveValue('0');
      fireEvent.change(select, { target: { value: '1' } });
      await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
      expect(FUNService.update_52.mock.calls[0][1].get('postgraduate_applicable')).toBe('1');
    });

    test('other inline saves send the stored value as before; the edit form never sends it', async () => {
      FUNService.update_52.mockResolvedValue({ data: 'OK' });
      renderGrid(HISTORIC_FILING, [{ ...professional, postgraduate_applicable: true }]);
      await screen.findByRole('combobox', { name: 'Postgrado — JUAN' });
      fireEvent.change(screen.getByRole('combobox', { name: 'FUN — JUAN' }), { target: { value: '1' } });
      await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
      expect(FUNService.update_52.mock.calls[0][1].get('postgraduate_applicable')).toBe('1');
      fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
      fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'PÉREZ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
      await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(2));
      expect(FUNService.update_52.mock.calls[1][1].has('postgraduate_applicable')).toBe(false);
    });
  });

  test('the registry is asked again after the edit form saves and when the window regains focus', async () => {
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
    renderGrid(NEW_FILING);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Editar JUAN PEREZ' }));
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'PÉREZ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar profesional' }));
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalledTimes(2));
    fetchPostgraduateEligibility.mockResolvedValue(judged());
    fireEvent.focus(window);
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'NO_APLICA'));
  });

  test.each([[-2, false], [-1, true], [0, true], [99, true], [100, false], [null, false], [undefined, false], [-101, false], [200, false], ['5', true]])(
    'state %s is in process: %s', (state, expected) => {
      expect(postgraduateAutomaticApplies(state)).toBe(expected);
    },
  );

  test('an old radication still in process is automatic; a new one already closed is frozen', async () => {
    renderGrid({ date: '2024-03-01', state: 7 });
    await waitFor(() => expect(badge()).toHaveAttribute('data-postgraduate-state', 'APLICA'));
  });

  test('a recent radication already closed keeps its stored value', async () => {
    renderGrid({ date: '2026-11-15', state: -101 });
    await waitFor(() => expect(fetchPostgraduateEligibility).toHaveBeenCalled());
    await Promise.resolve();
    expect(badge()).toHaveAttribute('data-postgraduate-state', 'CERRADO');
    expect(experienceCells().postgraduate).toHaveTextContent('NO APLICA');
  });
});

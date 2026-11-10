/**
 * FUN 5.2 "Añadir nuevo Profesional": a BD PROFESIONALES pick also fills the code and issue date of the person's most
 * recent validity certificate ("Cert. Vigencia"), which go to the single and the batch create. ESTADO is never sent.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/shared/api/http-common', () => ({ default: http }));

vi.mock('@/features/expediente/api/fun.service', () => ({
  default: { create_fun52: vi.fn(), create_fun52_batch: vi.fn(), update_52: vi.fn(), delete_52: vi.fn() },
}));

vi.mock('@/features/professionals/api/profesionals.service', () => ({
  default: {
    getByName: vi.fn(() => Promise.resolve({ data: [] })),
    createOrFind: vi.fn(() => Promise.resolve({ data: {} })),
  },
}));

vi.mock('@/shared/utils/swalAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  swalError: vi.fn(),
  swalLoading: vi.fn(),
  swalSuccess: vi.fn(),
}));

vi.mock('@/shared/components/data-table-bridge', () => ({
  default: () => React.createElement('div', { 'data-testid': 'datatable-stub' }),
}));

vi.mock('@/shared/components/vizualizer.component', () => ({ default: () => null }));

import FUNN52 from './fun_n_52';
import FUNService from '@/features/expediente/api/fun.service';
import profesionals from '@/features/professionals/api/profesionals.service';
import { swalError, swalSuccess } from '@/shared/utils/swalAdapter';

const ANA = {
  registryId: 9, givenNames: 'Ana María', surnames: 'Pérez', cc: '1098765432', email: 'ana@test.com',
  phone: '3001112233', registration: 'A123', registrationDate: '2010-05-04',
};
const LUIS = {
  registryId: 10, givenNames: 'Luis', surnames: 'Gómez', cc: '1234567', email: 'luis@test.com',
  phone: '3005556677', registration: 'B9', registrationDate: '2012-01-02',
};
const ANA_LABEL = 'ANA MARIA PEREZ · CC 1098765432 · MAT. A123';
const LUIS_LABEL = 'LUIS GOMEZ · CC 1234567 · MAT. B9';
const HINT = 'Tomado de BD PROFESIONALES (certificado más reciente).';
const ANA_CERTIFICATES = {
  data: [
    { id: 3, code: 'CVAD-2026-4717033', issueDate: '2026-10-01', status: 'VIGENTE' },
    { id: 1, code: 'CVAD-2025-0001', issueDate: '2025-04-01', status: 'VENCIDO' },
  ],
  latest: 3,
};
const LUIS_CERTIFICATES = { data: [{ id: 7, code: 'CV-LUIS-7', issueDate: '2026-06-15' }], latest: 7 };
const ELIGIBILITY = {
  registryId: 9,
  generalMonths: 180,
  roles: [
    { roleCode: 'ARQ_PROY', label: 'ARQUITECTO PROYECTISTA', requiredYears: 2, specificMonths: 40, specificSource: 'manual', specificExceedsGeneral: false, status: 'CUMPLE', selectable: true },
    { roleCode: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA', requiredYears: 2, specificMonths: null, specificSource: null, specificExceedsGeneral: false, status: 'SIN_REGISTRO', selectable: true },
  ],
};

const swaMsg = {
  title_wait: 'Espere...', text_wait: 'Procesando...', generic_eror_title: 'Error', generic_error_text: 'Error genérico',
  publish_success_title: 'Éxito', publish_success_text: 'Operación exitosa', text_footer: 'Footer',
};
const currentItem = { id: 1, fun_6s: [], fun_52s: [] };

let answers;

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const form = () => document.getElementById('form_fun_52_new');
const newToggle = () => document.querySelector('#funn_52').parentElement.querySelector('input[type="checkbox"]');
const searchBox = () => form().querySelector('input[name="search_52"]');
const certId = () => document.getElementById('f_52_cert_id');
const certDate = () => document.getElementById('f_52_cert_date');
const validityCalls = () => http.get.mock.calls.filter(([url]) => url.includes('/validity-certificates'));
const pickerButton = () => screen.queryByRole('button', { name: /AÑADIR ROLES SELECCIONADOS/ });
const classicButton = () => screen.queryByRole('button', { name: /AÑADIR ITEM/ });

async function openNewForm(user) {
  render(<FUNN52 swaMsg={swaMsg} currentItem={currentItem} requestUpdate={vi.fn()} />);
  await user.click(newToggle());
}

async function pick(label, query) {
  fireEvent.change(searchBox(), { target: { value: query } });
  await waitFor(() => expect([...form().querySelectorAll('datalist option')].map((option) => option.value)).toContain(label));
  fireEvent.change(searchBox(), { target: { value: label } });
}

describe('fun_n_52 validity certificate prefill', () => {
  beforeEach(() => {
    answers = {
      eligibility: () => Promise.reject({ response: { status: 404 } }),
      9: () => Promise.resolve({ data: ANA_CERTIFICATES }),
      10: () => Promise.resolve({ data: LUIS_CERTIFICATES }),
    };
    http.get.mockImplementation((url) => {
      if (url.startsWith('/professional-registry/lookup')) {
        const items = url.includes('luis') ? [LUIS] : url.includes('ana') ? [ANA] : [];
        return Promise.resolve({ data: { data: items } });
      }
      if (url.endsWith('/role-eligibility')) return answers.eligibility();
      const validity = url.match(/^\/professional-registry\/(\d+)\/validity-certificates$/);
      if (validity) return answers[validity[1]]();
      return Promise.resolve({ data: [] });
    });
    profesionals.createOrFind.mockResolvedValue({ data: {} });
    FUNService.create_fun52.mockResolvedValue({ data: 'OK' });
    FUNService.create_fun52_batch.mockResolvedValue({ status: 201, data: { created: [{ id: 31, role: 'ARQUITECTO PROYECTISTA' }] } });
  });

  afterEach(() => { vi.clearAllMocks(); });

  test('a pick fills the most recent certificate and the single create sends it without ESTADO', async () => {
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');

    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    expect(certDate().value).toBe('2026-10-01');
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(validityCalls()).toEqual([[
      '/professional-registry/9/validity-certificates', expect.objectContaining({ skipErrorLog: true, signal: expect.any(AbortSignal) }),
    ]]);

    await user.click(classicButton());
    await waitFor(() => expect(FUNService.create_fun52).toHaveBeenCalledTimes(1));
    const payload = FUNService.create_fun52.mock.calls[0][0];
    expect(payload.get('registration_certificate_id')).toBe('CVAD-2026-4717033');
    expect(payload.get('registration_certificate_date')).toBe('2026-10-01');
    expect(payload.has('registration_certificate_status')).toBe(false);
    await waitFor(() => expect(certId().value).toBe(''));
    expect(screen.queryByText(HINT)).toBeNull();
  }, 60000);

  test('the batch create sends the certificate as professional data, without ESTADO', async () => {
    answers.eligibility = () => Promise.resolve({ data: ELIGIBILITY });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(pickerButton()).toBeInTheDocument());
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));

    await user.click(screen.getByRole('checkbox', { name: 'ARQUITECTO PROYECTISTA' }));
    await user.click(pickerButton());

    await waitFor(() => expect(FUNService.create_fun52_batch).toHaveBeenCalledTimes(1));
    const { professional } = FUNService.create_fun52_batch.mock.calls[0][0];
    expect(professional).toMatchObject({ registration_certificate_id: 'CVAD-2026-4717033', registration_certificate_date: '2026-10-01' });
    expect(professional).not.toHaveProperty('registration_certificate_status');
  }, 60000);

  test('an older batch endpoint that refuses the certificate fields gets the batch again without them', async () => {
    answers.eligibility = () => Promise.resolve({ data: ELIGIBILITY });
    FUNService.create_fun52_batch.mockRejectedValueOnce({
      response: { status: 400, data: { message: 'El campo professional.registration_certificate_id no se puede registrar con esta operación.' } },
    });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(pickerButton()).toBeInTheDocument());
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await user.click(screen.getByRole('checkbox', { name: 'ARQUITECTO PROYECTISTA' }));
    await user.click(pickerButton());

    await waitFor(() => expect(FUNService.create_fun52_batch).toHaveBeenCalledTimes(2));
    const retried = FUNService.create_fun52_batch.mock.calls[1][0].professional;
    expect(retried).not.toHaveProperty('registration_certificate_id');
    expect(retried).not.toHaveProperty('registration_certificate_date');
    expect(retried.name).toBe('ANA MARÍA');
    await waitFor(() => expect(swalSuccess).toHaveBeenCalledWith(expect.objectContaining({
      icon: 'warning',
      text: 'Los profesionales se registraron, pero el servidor no admite aún el certificado de vigencia; regístrelo desde el módulo jurídico.',
    })));
  }, 60000);

  test('a successful batch with the certificate shows the usual success message', async () => {
    answers.eligibility = () => Promise.resolve({ data: ELIGIBILITY });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(pickerButton()).toBeInTheDocument());
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await user.click(screen.getByRole('checkbox', { name: 'ARQUITECTO PROYECTISTA' }));
    await user.click(pickerButton());

    await waitFor(() => expect(swalSuccess).toHaveBeenCalledTimes(1));
    expect(swalSuccess.mock.calls[0][0]).toMatchObject({ text: 'Operación exitosa' });
    expect(swalSuccess.mock.calls[0][0]).not.toHaveProperty('icon');
  }, 60000);

  test('another 400 about the certificate is shown and the batch is not retried', async () => {
    answers.eligibility = () => Promise.resolve({ data: ELIGIBILITY });
    const message = 'El campo registration_certificate_id supera la longitud máxima permitida (255 caracteres).';
    FUNService.create_fun52_batch.mockRejectedValueOnce({ response: { status: 400, data: { message } } });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(pickerButton()).toBeInTheDocument());
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await user.click(screen.getByRole('checkbox', { name: 'ARQUITECTO PROYECTISTA' }));
    await user.click(pickerButton());

    await waitFor(() => expect(swalError).toHaveBeenCalledWith(expect.objectContaining({ text: message })));
    expect(FUNService.create_fun52_batch).toHaveBeenCalledTimes(1);
    expect(swalSuccess).not.toHaveBeenCalled();
  }, 60000);

  test('editing the cédula after a pick drops the prefilled certificate from the create', async () => {
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));

    await user.clear(document.getElementById('f_522'));
    await user.type(document.getElementById('f_522'), '55667788');

    expect(certId().value).toBe('');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();
    await user.click(classicButton());
    await waitFor(() => expect(FUNService.create_fun52).toHaveBeenCalledTimes(1));
    const payload = FUNService.create_fun52.mock.calls[0][0];
    expect(payload.get('id_number')).toBe('55.667.788');
    expect(payload.has('registration_certificate_id')).toBe(false);
    expect(payload.has('registration_certificate_date')).toBe(false);
  }, 60000);

  test('editing the name keeps a certificate the user typed', async () => {
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await user.type(certId(), '-B');

    await user.type(document.getElementById('f_5211'), 'X');

    expect(certId().value).toBe('CVAD-2026-4717033-B');
    expect(certDate().value).toBe('2026-10-01');
  }, 60000);

  test('a late answer after the cédula was edited is ignored', async () => {
    const anaAnswer = deferred();
    answers[9] = () => anaAnswer.promise;
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));

    await user.type(document.getElementById('f_522'), '9');
    expect(validityCalls()[0][1].signal.aborted).toBe(true);
    anaAnswer.resolve({ data: ANA_CERTIFICATES });
    await anaAnswer.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(certId().value).toBe('');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();
  }, 60000);

  test.each([
    ['404 (older backend)', { response: { status: 404 } }],
    ['403 (no registry read)', { response: { status: 403 } }],
    ['a network error', new Error('Network Error')],
  ])('on %s the fields stay empty and the pick still works', async (_, error) => {
    answers[9] = () => Promise.reject(error);
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');

    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    expect(document.getElementById('f_5211').value).toBe('ANA MARÍA');
    expect(document.getElementById('f_526').value).toBe('A123');
    expect(certId().value).toBe('');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();

    await user.click(classicButton());
    await waitFor(() => expect(FUNService.create_fun52).toHaveBeenCalledTimes(1));
    const payload = FUNService.create_fun52.mock.calls[0][0];
    expect(payload.has('registration_certificate_id')).toBe(false);
    expect(payload.has('registration_certificate_date')).toBe(false);
  }, 60000);

  test('an external suggestion makes no certificate request', async () => {
    profesionals.getByName.mockResolvedValue({ data: [{ id: 4, name: 'Pedro', surname: 'Ruiz', id_number: '55' }] });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick('PEDRO RUIZ · CC 55', 'pedro');

    expect(document.getElementById('f_5211').value).toBe('PEDRO');
    expect(validityCalls()).toHaveLength(0);
    expect(certId().value).toBe('');
  }, 60000);

  test('the answer for an earlier pick is ignored', async () => {
    // Luis has no certificate, so the fields are empty when Ana's late answer arrives: only the stale guard keeps it out.
    const anaAnswer = deferred();
    answers[9] = () => anaAnswer.promise;
    answers[10] = () => Promise.resolve({ data: { data: [], latest: null } });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    await pick(LUIS_LABEL, 'luis');
    await waitFor(() => expect(validityCalls()).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 0));

    anaAnswer.resolve({ data: ANA_CERTIFICATES });
    await anaAnswer.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.getElementById('f_5211').value).toBe('LUIS');
    expect(certId().value).toBe('');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();
    expect(validityCalls()[0][1].signal.aborted).toBe(true);
  }, 60000);

  test('a newer pick fills its own certificate', async () => {
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await pick(LUIS_LABEL, 'luis');

    await waitFor(() => expect(certId().value).toBe('CV-LUIS-7'));
    expect(certDate().value).toBe('2026-06-15');
  }, 60000);

  test('a later pick replaces the previous prefill, and clears it when the new person has none', async () => {
    answers[10] = () => Promise.resolve({ data: { data: [], latest: null } });
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await pick(LUIS_LABEL, 'luis');

    await waitFor(() => expect(validityCalls()).toHaveLength(2));
    expect(certId().value).toBe('');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();
  }, 60000);

  test('a certificate the user already typed is not overwritten', async () => {
    const anaAnswer = deferred();
    answers[9] = () => anaAnswer.promise;
    const user = userEvent.setup();
    await openNewForm(user);
    await user.type(certId(), 'MANUAL-1');
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    anaAnswer.resolve({ data: ANA_CERTIFICATES });
    await anaAnswer.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(certId().value).toBe('MANUAL-1');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();
    expect(document.getElementById('f_5211').value).toBe('ANA MARÍA');
  }, 60000);

  test('a prefilled value the user edits is kept on the next pick', async () => {
    const user = userEvent.setup();
    await openNewForm(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CVAD-2026-4717033'));
    await user.type(certId(), '-B');
    expect(screen.queryByText(HINT)).toBeNull();

    await pick(LUIS_LABEL, 'luis');
    await waitFor(() => expect(validityCalls()).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(certId().value).toBe('CVAD-2026-4717033-B');
    expect(certDate().value).toBe('2026-10-01');
  }, 60000);
});

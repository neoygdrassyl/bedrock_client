/**
 * FUN 5.2 "Actualizar Profesional": a BD PROFESIONALES pick in the edit form replaces the row's validity certificate
 * only with a more recent one; update_52 gets the code and date only when they changed, and never ESTADO.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/shared/api/http-common', () => ({ default: http }));

vi.mock('@/features/expediente/api/fun.service', () => ({
  default: { create_fun52: vi.fn(), create_fun52_batch: vi.fn(), update_52: vi.fn(), delete_52: vi.fn() },
}));

vi.mock('@/features/professionals/api/profesionals.service', () => ({
  default: { getByName: vi.fn(() => Promise.resolve({ data: [] })), createOrFind: vi.fn(() => Promise.resolve({ data: {} })) },
}));

vi.mock('@/shared/utils/swalAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  swalError: vi.fn(),
  swalLoading: vi.fn(),
  swalSuccess: vi.fn(),
}));

// The list renders each row's cells, so the "Modificar Item" action can be clicked.
vi.mock('@/shared/components/data-table-bridge', () => ({
  default: ({ columns, data }) => React.createElement('div', { 'data-testid': 'datatable-stub' }, (data || []).map((row) => (
    React.createElement('div', { key: row.id }, columns.map((column, index) => (
      React.createElement('span', { key: index }, column.cell ? column.cell(row) : null)
    )))
  ))),
}));

vi.mock('@/shared/components/vizualizer.component', () => ({ default: () => null }));

import FUNN52 from './fun_n_52';
import FUNService from '@/features/expediente/api/fun.service';

const ROW = {
  id: 77, fun0Id: 1, name: 'ANA MARIA', surname: 'PEREZ', id_number: '1.098.765.432', number: '300', email: 'a@b.co',
  role: 'ARQUITECTO PROYECTISTA', registration: 'A123', registration_date: '2005-01-10', supervision: 'N/A', sanction: 0,
  expirience: null, expirience_specific: false, docs: '', active: 1,
  registration_certificate_id: 'CV-ROW-1', registration_certificate_date: '2026-03-01', registration_certificate_status: 'HABILITADO',
};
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
const RESET_NOTE = 'Al guardar, el ESTADO del certificado volverá a Pendiente.';
const certificates = (...items) => ({ data: { data: items, latest: items[0]?.id ?? null } });
const NEWER = { id: 3, code: 'CV-BD-NEW', issueDate: '2026-10-01' };

const swaMsg = {
  title_wait: 'Espere...', text_wait: 'Procesando...', generic_eror_title: 'Error', generic_error_text: 'Error genérico',
  publish_success_title: 'Éxito', publish_success_text: 'Operación exitosa', text_footer: 'Footer',
};

let answers;

const deferred = () => {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const editForm = () => document.getElementById('form_fun_52_edit');
const certId = () => document.getElementById('f_52_cert_id_edit');
const certDate = () => document.getElementById('f_52_cert_date_edit');
const validityCalls = () => http.get.mock.calls.filter(([url]) => url.includes('/validity-certificates'));

function renderList(row = ROW) {
  render(<FUNN52 swaMsg={swaMsg} currentItem={{ id: 1, fun_6s: [], fun_52s: [row] }} requestUpdate={vi.fn()} />);
}

async function openEdit(user, row = ROW) {
  renderList(row);
  await user.click(screen.getByTitle('Modificar Item').querySelector('[role="button"]'));
  await waitFor(() => expect(editForm()).toBeInTheDocument());
}

async function pick(label, query) {
  const box = editForm().querySelector('input[name="search_52"]') || within(editForm()).getAllByRole('combobox')[0];
  fireEvent.change(box, { target: { value: query } });
  await waitFor(() => expect([...editForm().querySelectorAll('datalist option')].map((option) => option.value)).toContain(label));
  fireEvent.change(box, { target: { value: label } });
}

async function save(user) {
  await user.click(screen.getByRole('button', { name: /GUARDAR CAMBIOS/ }));
  await waitFor(() => expect(FUNService.update_52).toHaveBeenCalledTimes(1));
  return FUNService.update_52.mock.calls[0][1];
}

describe('fun_n_52 Actualizar Profesional, validity certificate', () => {
  beforeEach(() => {
    answers = { 9: () => Promise.resolve(certificates(NEWER)), 10: () => Promise.resolve(certificates()) };
    http.get.mockImplementation((url) => {
      if (url.startsWith('/professional-registry/lookup')) {
        const items = url.includes('luis') ? [LUIS] : url.includes('ana') ? [ANA] : [];
        return Promise.resolve({ data: { data: items } });
      }
      if (url.endsWith('/role-eligibility')) return Promise.reject({ response: { status: 404 } });
      const validity = url.match(/^\/professional-registry\/(\d+)\/validity-certificates$/);
      if (validity) return answers[validity[1]]();
      return Promise.resolve({ data: [] });
    });
    FUNService.update_52.mockResolvedValue({ data: 'OK' });
  });

  afterEach(() => { vi.clearAllMocks(); });

  test('shows the row certificate; saving untouched sends no certificate field and never ESTADO', async () => {
    const user = userEvent.setup();
    await openEdit(user);
    expect(certId().value).toBe('CV-ROW-1');
    expect(certDate().value).toBe('2026-03-01');
    expect(validityCalls()).toHaveLength(0);

    const payload = await save(user);
    expect(payload.has('registration_certificate_id')).toBe(false);
    expect(payload.has('registration_certificate_date')).toBe(false);
    expect(payload.has('registration_certificate_status')).toBe(false);
  }, 60000);

  test('a more recent BD certificate replaces the row one and goes to update_52 without ESTADO', async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await pick(ANA_LABEL, 'ana');

    await waitFor(() => expect(certId().value).toBe('CV-BD-NEW'));
    expect(certDate().value).toBe('2026-10-01');
    expect(within(editForm()).getByText(HINT)).toBeInTheDocument();
    expect(within(editForm()).getByText(HINT).closest('[aria-live="polite"]')).not.toBeNull();
    expect(within(editForm()).getByText(RESET_NOTE)).toBeInTheDocument();

    const payload = await save(user);
    expect(payload.get('registration_certificate_id')).toBe('CV-BD-NEW');
    expect(payload.get('registration_certificate_date')).toBe('2026-10-01');
    expect(payload.has('registration_certificate_status')).toBe(false);
  }, 60000);

  test.each([
    ['the same date', { id: 5, code: 'CV-BD-SAME', issueDate: '2026-03-01' }],
    ['an older date', { id: 6, code: 'CV-BD-OLD', issueDate: '2025-12-31' }],
  ])('a BD certificate with %s keeps the row one', async (_, bd) => {
    answers[9] = () => Promise.resolve(certificates(bd));
    const user = userEvent.setup();
    await openEdit(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    await flush();

    expect(certId().value).toBe('CV-ROW-1');
    expect(certDate().value).toBe('2026-03-01');
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.queryByText(RESET_NOTE)).toBeNull();
    const payload = await save(user);
    expect(payload.has('registration_certificate_id')).toBe(false);
    expect(payload.has('registration_certificate_date')).toBe(false);
  }, 60000);

  test('a row without a certificate date gets the BD one, even with a code', async () => {
    const user = userEvent.setup();
    await openEdit(user, { ...ROW, registration_certificate_id: 'CV-NO-DATE', registration_certificate_date: null });
    expect(certDate().value).toBe('');
    await pick(ANA_LABEL, 'ana');

    await waitFor(() => expect(certId().value).toBe('CV-BD-NEW'));
    expect(certDate().value).toBe('2026-10-01');
    const payload = await save(user);
    expect(payload.get('registration_certificate_id')).toBe('CV-BD-NEW');
    expect(payload.get('registration_certificate_date')).toBe('2026-10-01');
  }, 60000);

  test.each([
    ['404', { response: { status: 404 } }],
    ['403', { response: { status: 403 } }],
    ['a network error', new Error('Network Error')],
  ])('on %s the row certificate stays and the pick still fills the person', async (_, error) => {
    answers[9] = () => Promise.reject(error);
    const user = userEvent.setup();
    await openEdit(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    await flush();

    expect(document.getElementById('f_5211_edit').value).toBe('ANA MARÍA');
    expect(certId().value).toBe('CV-ROW-1');
    expect(certDate().value).toBe('2026-03-01');
    expect(screen.queryByText(HINT)).toBeNull();
  }, 60000);

  test('the answer for an earlier pick is ignored', async () => {
    const anaAnswer = deferred();
    answers[9] = () => anaAnswer.promise;
    const user = userEvent.setup();
    await openEdit(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    await pick(LUIS_LABEL, 'luis');
    await waitFor(() => expect(validityCalls()).toHaveLength(2));
    await flush();

    anaAnswer.resolve(certificates(NEWER));
    await anaAnswer.promise;
    await flush();

    expect(validityCalls()[0][1].signal.aborted).toBe(true);
    expect(certId().value).toBe('CV-ROW-1');
    expect(certDate().value).toBe('2026-03-01');
    expect(screen.queryByText(HINT)).toBeNull();
  }, 60000);

  test('a certificate typed in this edit is not overwritten, even by a more recent one', async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await user.clear(certDate());
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));
    await flush();

    expect(certId().value).toBe('CV-ROW-1');
    expect(certDate().value).toBe('');
    expect(screen.queryByText(HINT)).toBeNull();
  }, 60000);

  test('editing the cédula after the pick gives back the row certificate', async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CV-BD-NEW'));

    await user.type(document.getElementById('f_522_edit'), '9');

    expect(certId().value).toBe('CV-ROW-1');
    expect(certDate().value).toBe('2026-03-01');
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.queryByText(RESET_NOTE)).toBeNull();
    const payload = await save(user);
    expect(payload.has('registration_certificate_id')).toBe(false);
    expect(payload.has('registration_certificate_date')).toBe(false);
  }, 60000);

  test('a late answer after the cédula was edited is ignored', async () => {
    const anaAnswer = deferred();
    answers[9] = () => anaAnswer.promise;
    const user = userEvent.setup();
    await openEdit(user);
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(validityCalls()).toHaveLength(1));

    await user.type(document.getElementById('f_522_edit'), '9');
    anaAnswer.resolve(certificates(NEWER));
    await anaAnswer.promise;
    await flush();

    expect(validityCalls()[0][1].signal.aborted).toBe(true);
    expect(certId().value).toBe('CV-ROW-1');
  }, 60000);

  test('clearing the certificate sends both fields empty, without ESTADO, and warns about the reset', async () => {
    const user = userEvent.setup();
    await openEdit(user);
    expect(screen.queryByText(RESET_NOTE)).toBeNull();
    await user.clear(certId());
    await user.clear(certDate());
    expect(within(editForm()).getByText(RESET_NOTE)).toBeInTheDocument();

    const payload = await save(user);
    expect(payload.get('registration_certificate_id')).toBe('');
    expect(payload.get('registration_certificate_date')).toBe('');
    expect(payload.has('registration_certificate_status')).toBe(false);
  }, 60000);

  test('a row still Pendiente shows no reset note when its certificate is replaced', async () => {
    const user = userEvent.setup();
    await openEdit(user, { ...ROW, registration_certificate_status: null });
    await pick(ANA_LABEL, 'ana');
    await waitFor(() => expect(certId().value).toBe('CV-BD-NEW'));
    expect(screen.queryByText(RESET_NOTE)).toBeNull();
  }, 60000);

  test('the edit pick leaves the new form alone', async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await user.click(document.querySelector('#funn_52').parentElement.querySelector('input[type="checkbox"]'));
    await user.type(document.getElementById('f_52_cert_id'), 'NEW-TYPED');
    await pick(ANA_LABEL, 'ana');

    await waitFor(() => expect(certId().value).toBe('CV-BD-NEW'));
    expect(document.getElementById('f_52_cert_id').value).toBe('NEW-TYPED');
    expect(document.getElementById('f_52_cert_date').value).toBe('');
    expect(document.getElementById('f_52_cert_source')).toBeNull();
    expect(document.getElementById('f_52_cert_source_edit')).not.toBeNull();
  }, 60000);
});

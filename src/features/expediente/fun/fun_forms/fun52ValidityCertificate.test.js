import { beforeEach, describe, expect, test, vi } from 'vitest';

const service = vi.hoisted(() => ({ validityCertificatesForPick: vi.fn() }));
vi.mock('@/features/professional-registry', () => ({ professionalRegistryService: service }));

import { fetchLatestValidityCertificate, isNewerCertificate, latestValidityCertificate } from './fun52ValidityCertificate';

describe('latestValidityCertificate', () => {
  test('picks the latest issue date, whatever the list order', () => {
    expect(latestValidityCertificate([
      { id: 1, code: 'CV-OLD', issueDate: '2025-01-10' },
      { id: 3, code: 'CV-NEW', issueDate: '2026-10-01' },
      { id: 2, code: 'CV-MID', issueDate: '2026-02-15' },
    ])).toEqual({ code: 'CV-NEW', issueDate: '2026-10-01' });
  });

  test('on the same issue date the highest id wins, as the BD "Más reciente" mark', () => {
    expect(latestValidityCertificate([
      { id: 8, code: 'CV-B', issueDate: '2026-10-01' },
      { id: 12, code: 'CV-C', issueDate: '2026-10-01' },
      { id: 5, code: 'CV-A', issueDate: '2026-10-01' },
    ])).toEqual({ code: 'CV-C', issueDate: '2026-10-01' });
  });

  test('trims the code, cuts a datetime to its date and skips entries without code or date', () => {
    expect(latestValidityCertificate([
      { id: 9, code: '  ', issueDate: '2026-12-01' },
      { id: 10, code: 'CV-X', issueDate: null },
      { id: 4, code: ' CV-OK ', issueDate: '2026-03-05T00:00:00.000Z' },
    ])).toEqual({ code: 'CV-OK', issueDate: '2026-03-05' });
  });

  test('malformed issue dates are ignored before comparing', () => {
    expect(latestValidityCertificate([
      { id: 9, code: 'CV-BAD-1', issueDate: '2099/12/31' },
      { id: 8, code: 'CV-BAD-2', issueDate: '2099-12-31 junk' },
      { id: 7, code: 'CV-BAD-3', issueDate: '31-12-2099' },
      { id: 2, code: 'CV-OK', issueDate: '2026-01-05' },
    ])).toEqual({ code: 'CV-OK', issueDate: '2026-01-05' });
    expect(latestValidityCertificate([{ id: 1, code: 'CV-BAD', issueDate: '2026-13' }])).toBeNull();
  });

  test('no certificates (or not a list) is null', () => {
    expect(latestValidityCertificate([])).toBeNull();
    expect(latestValidityCertificate(undefined)).toBeNull();
    expect(latestValidityCertificate({ data: [] })).toBeNull();
  });
});

describe('fetchLatestValidityCertificate', () => {
  beforeEach(() => { service.validityCertificatesForPick.mockReset(); });

  test('reads the registry list and returns its latest certificate', async () => {
    const controller = new AbortController();
    service.validityCertificatesForPick.mockResolvedValue({ data: { data: [
      { id: 1, code: 'CV-1', issueDate: '2025-01-01' }, { id: 2, code: 'CV-2', issueDate: '2026-01-01' },
    ], latest: 2 } });
    await expect(fetchLatestValidityCertificate(9, { signal: controller.signal })).resolves.toEqual({ code: 'CV-2', issueDate: '2026-01-01' });
    expect(service.validityCertificatesForPick).toHaveBeenCalledWith(9, { signal: controller.signal });
  });

  test.each([
    ['an older backend (404)', { response: { status: 404 } }],
    ['a role without registry read (403)', { response: { status: 403 } }],
    ['the network', new Error('Network Error')],
  ])('resolves null on %s', async (_, error) => {
    service.validityCertificatesForPick.mockRejectedValue(error);
    await expect(fetchLatestValidityCertificate(9)).resolves.toBeNull();
  });

  test('without a BD PROFESIONALES id makes no request', async () => {
    await expect(fetchLatestValidityCertificate(null)).resolves.toBeNull();
    expect(service.validityCertificatesForPick).not.toHaveBeenCalled();
  });
});

describe('isNewerCertificate', () => {
  const bd = { code: 'CV-BD', issueDate: '2026-10-01' };

  test('a later BD issue date replaces the form certificate', () => {
    expect(isNewerCertificate(bd, '2026-09-30')).toBe(true);
    expect(isNewerCertificate(bd, '2025-10-01T00:00:00.000Z')).toBe(true);
  });

  test('the same or an earlier BD issue date keeps the form certificate', () => {
    expect(isNewerCertificate(bd, '2026-10-01')).toBe(false);
    expect(isNewerCertificate(bd, '2026-10-02')).toBe(false);
  });

  test('a form without a date takes the BD certificate', () => {
    expect(isNewerCertificate(bd, '')).toBe(true);
    expect(isNewerCertificate(bd, null)).toBe(true);
  });

  test('a malformed BD issue date never replaces, and a malformed form date is kept', () => {
    ['2026/10/01', '01-10-2026', '2026-10-1', '2026-10-01x', 'mañana', ''].forEach((issueDate) => {
      expect(isNewerCertificate({ code: 'CV', issueDate }, '')).toBe(false);
      expect(isNewerCertificate({ code: 'CV', issueDate }, '2020-01-01')).toBe(false);
    });
    expect(isNewerCertificate({ code: 'CV', issueDate: 20261001 }, '')).toBe(false);
    expect(isNewerCertificate(bd, 'fecha')).toBe(false);
  });

  test('without a BD certificate nothing is replaced', () => {
    expect(isNewerCertificate(null, '')).toBe(false);
  });
});

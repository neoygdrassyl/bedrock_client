import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../shared/api/http-common', () => ({ default: http }));

import { fetchLatestValidityCertificates } from './registryValidityCertificates';

describe('fetchLatestValidityCertificates', () => {
  beforeEach(() => { http.get.mockReset(); });

  it('asks once for every distinct FUN 5.2 id and keeps only usable certificates', async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          11: { code: 'CVAD-1', issueDate: '2026-10-01', registryId: 7, certificateId: 3, hasFile: true },
          12: null,
          13: { code: '', issueDate: '2026-10-01' },
          14: [],
        },
      },
    });
    const certificates = await fetchLatestValidityCertificates([11, '12', 13, 14, 11, null, 'x']);
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get.mock.calls[0][0]).toBe('/professional-registry/validity-certificates/latest?fun52Ids=11,12,13,14');
    expect(http.get.mock.calls[0][1]).toMatchObject({ skipErrorLog: true, skipDovelaErrorCapture: true });
    expect(certificates).toEqual({ 11: { code: 'CVAD-1', issueDate: '2026-10-01' } });
  });

  it('does not call the backend without ids', async () => {
    expect(await fetchLatestValidityCertificates([])).toEqual({});
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each([
    ['an older backend (404)', () => Promise.reject(Object.assign(new Error('nf'), { response: { status: 404 } }))],
    ['a server error', () => Promise.reject(Object.assign(new Error('boom'), { response: { status: 500 } }))],
    ['a network failure', () => Promise.reject(new Error('Network Error'))],
    ['an unexpected body', () => Promise.resolve({ data: [] })],
  ])('resolves to an empty map on %s', async (_label, answer) => {
    http.get.mockImplementation(answer);
    expect(await fetchLatestValidityCertificates([1])).toEqual({});
  });
});

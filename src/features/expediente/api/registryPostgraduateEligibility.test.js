import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../shared/api/http-common', () => ({ default: http }));

import { fetchPostgraduateEligibility } from './registryPostgraduateEligibility';

const degree = (extra) => ({
  type: 'MAESTRIA', typeLabel: 'MAESTRÍA', area: 'GEOTECNIA', areaLabel: 'Geotecnia', name: 'Maestría en Geotecnia',
  foreign: false, validated: null, qualifies: true, ...extra,
});

describe('fetchPostgraduateEligibility', () => {
  beforeEach(() => { http.get.mockReset(); });

  it('asks once for every distinct FUN 5.2 id and keeps only judged rows', async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          11: { applies: true, roleCode: 'GEOTEC', degrees: [degree(), degree({ name: 'Master in Soils', foreign: true, validated: false, qualifies: false })] },
          12: null,
          13: { applies: false, roleCode: 'TOPOGRAFO', degrees: [] },
          14: [],
          15: { roleCode: 'GEOTEC', degrees: [] },
        },
      },
    });
    const entries = await fetchPostgraduateEligibility([11, '12', 13, 14, 15, 11, null, 'x']);
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get.mock.calls[0][0]).toBe('/professional-registry/postgraduates/eligibility?fun52Ids=11,12,13,14,15');
    expect(http.get.mock.calls[0][1]).toMatchObject({ skipErrorLog: true, skipDovelaErrorCapture: true });
    expect(Object.keys(entries)).toEqual(['11', '12', '13', '14', '15']);
    expect([entries[12], entries[14], entries[15]]).toEqual([null, null, null]);
    expect(entries[11].applies).toBe(true);
    expect(entries[11].degrees.map(item => item.name)).toEqual(['Maestría en Geotecnia']);
    expect(entries[11].unvalidated).toEqual([expect.objectContaining({ name: 'Master in Soils', foreign: true, validated: false, qualifies: false })]);
    expect(entries[13]).toEqual({ applies: false, roleCode: 'TOPOGRAFO', degrees: [], unvalidated: [], otherAreas: 0 });
  });

  it('never believes applies without a qualifying degree, and judges a foreign degree when qualifies is missing', async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          1: { applies: true, roleCode: 'GEOTEC', degrees: [], otherAreas: 2 },
          2: { applies: true, roleCode: 'GEOTEC', degrees: [{ ...degree(), qualifies: undefined, foreign: true, validated: false }] },
          3: { applies: true, roleCode: 'GEOTEC', degrees: [{ ...degree(), qualifies: undefined, foreign: true, validated: true }] },
        },
      },
    });
    const entries = await fetchPostgraduateEligibility([1, 2, 3]);
    expect([entries[1].applies, entries[2].applies, entries[3].applies]).toEqual([false, false, true]);
    expect(entries[2].unvalidated).toHaveLength(1);
    expect([entries[1].otherAreas, entries[2].otherAreas]).toEqual([2, 0]);
  });

  it('does not call the backend without ids', async () => {
    expect(await fetchPostgraduateEligibility([])).toEqual({});
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each([
    ['an older backend (404)', () => Promise.reject(Object.assign(new Error('nf'), { response: { status: 404 } }))],
    ['a server error', () => Promise.reject(Object.assign(new Error('boom'), { response: { status: 500 } }))],
    ['a network failure', () => Promise.reject(new Error('Network Error'))],
    ['an unexpected body', () => Promise.resolve({ data: [] })],
  ])('resolves to null (the registry could not be asked) on %s', async (_label, answer) => {
    http.get.mockImplementation(answer);
    expect(await fetchPostgraduateEligibility([1])).toBeNull();
  });
});

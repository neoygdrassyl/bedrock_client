import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../shared/api/http-common', () => ({ default: http }));

import { ELIGIBILITY_MODE, fetchPostgraduateEligibility } from './registryPostgraduateEligibility';

const degree = (extra) => ({
  type: 'MAESTRIA', typeLabel: 'MAESTRÍA', area: 'GEOTECNIA', areaLabel: 'Geotecnia', name: 'Maestría en Geotecnia',
  foreign: false, validated: null, qualifies: true, ...extra,
});

describe('fetchPostgraduateEligibility', () => {
  beforeEach(() => { http.get.mockReset(); });

  it('asks once for every distinct FUN 5.2 id and gives every id a key (null when not judged)', async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          11: { applies: true, roleCode: 'GEOTEC', degrees: [degree(), degree({ name: 'Master in Soils', foreign: true, validated: false, qualifies: false })] },
          12: null,
          13: { applies: false, roleCode: 'DIR_CONSTR', degrees: [], otherAreas: 1 },
          14: [],
          15: { roleCode: 'GEOTEC', degrees: [] },
        },
      },
    });
    const { mode, entries } = await fetchPostgraduateEligibility([11, '12', 13, 14, 15, 11, null, 'x']);
    expect(mode).toBe(ELIGIBILITY_MODE.AUTOMATIC);
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get.mock.calls[0][0]).toBe('/professional-registry/postgraduates/eligibility?fun52Ids=11,12,13,14,15');
    expect(http.get.mock.calls[0][1]).toMatchObject({ skipErrorLog: true, skipDovelaErrorCapture: true });
    expect(Object.keys(entries)).toEqual(['11', '12', '13', '14', '15']);
    expect([entries[12], entries[14], entries[15]]).toEqual([null, null, null]);
    expect(entries[11].applies).toBe(true);
    expect(entries[11].degrees.map(item => item.name)).toEqual(['Maestría en Geotecnia']);
    expect(entries[11].unvalidated).toEqual([expect.objectContaining({ name: 'Master in Soils', foreign: true, validated: false, qualifies: false })]);
    expect(entries[13]).toEqual({ applies: false, roleCode: 'DIR_CONSTR', degrees: [], unvalidated: [], otherAreas: 1 });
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
    const { entries } = await fetchPostgraduateEligibility([1, 2, 3]);
    expect([entries[1].applies, entries[2].applies, entries[3].applies]).toEqual([false, false, true]);
    expect(entries[2].unvalidated).toHaveLength(1);
    expect([entries[1].otherAreas, entries[2].otherAreas]).toEqual([2, 0]);
  });

  it('splits more than 100 ids into several requests instead of dropping them', async () => {
    http.get.mockImplementation(async (url) => {
      const ids = url.split('fun52Ids=')[1].split(',');
      return { data: { data: Object.fromEntries(ids.map(id => [id, { applies: false, roleCode: 'GEOTEC', degrees: [] }])) } };
    });
    const ids = Array.from({ length: 205 }, (_, index) => index + 1);
    const { mode, entries } = await fetchPostgraduateEligibility(ids);
    expect(mode).toBe(ELIGIBILITY_MODE.AUTOMATIC);
    expect(http.get).toHaveBeenCalledTimes(3);
    expect(http.get.mock.calls.map(call => call[0].split('fun52Ids=')[1].split(',').length)).toEqual([100, 100, 5]);
    expect(Object.keys(entries)).toHaveLength(205);
  });

  it('does not call the backend without ids', async () => {
    expect(await fetchPostgraduateEligibility([])).toEqual({ mode: ELIGIBILITY_MODE.AUTOMATIC, entries: {} });
    expect(http.get).not.toHaveBeenCalled();
  });

  it('tells a server without the feature (404) apart from a transient failure', async () => {
    http.get.mockRejectedValue(Object.assign(new Error('nf'), { response: { status: 404 } }));
    expect(await fetchPostgraduateEligibility([1])).toEqual({ mode: ELIGIBILITY_MODE.LEGACY, entries: {} });
  });

  it.each([
    ['a server error', () => Promise.reject(Object.assign(new Error('boom'), { response: { status: 500 } }))],
    ['a network failure', () => Promise.reject(new Error('Network Error'))],
    ['an unexpected body', () => Promise.resolve({ data: [] })],
  ])('is unavailable (never "it does not apply") on %s', async (_label, answer) => {
    http.get.mockImplementation(answer);
    expect(await fetchPostgraduateEligibility([1])).toEqual({ mode: ELIGIBILITY_MODE.UNAVAILABLE, entries: {} });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

const { getMock, putMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  putMock: vi.fn(),
}));

vi.mock('../../../shared/api/http-common', () => ({
  default: {
    get: getMock,
    post: vi.fn(),
    put: putMock,
    delete: vi.fn(),
  },
}));

import FUNService from './fun.service';
import { clearPendingRequests } from '../../../shared/api/requestCache';

afterEach(() => {
  clearPendingRequests();
  vi.clearAllMocks();
});

describe('FUNService request dedupe', () => {
  it('comparte la misma request en vuelo para get_fun_IdPublic', () => {
    getMock.mockImplementation(() => new Promise(() => {}));

    const first = FUNService.get_fun_IdPublic('68001-1-25-0233');
    const second = FUNService.get_fun_IdPublic('68001-1-25-0233');

    expect(second).toBe(first);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith('/fun/get/idpublic/68001-1-25-0233');
  });

  it('permite declarar silencioso un lookup exacto especulativo', () => {
    getMock.mockImplementation(() => new Promise(() => {}));

    FUNService.get_fun_IdPublic('68001-1-25-0233', { skipErrorLog: true });

    expect(getMock).toHaveBeenCalledWith(
      '/fun/get/idpublic/68001-1-25-0233',
      { skipErrorLog: true },
    );
  });

  it('comparte la misma request en vuelo para getSummaryByIdPublic', () => {
    getMock.mockImplementation(() => new Promise(() => {}));

    const first = FUNService.getSummaryByIdPublic('68001-1-25-0233');
    const second = FUNService.getSummaryByIdPublic('68001-1-25-0233');

    expect(second).toBe(first);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith('/fun/get/summary/68001-1-25-0233');
  });

  it('permite silenciar el summary opcional y codifica los términos de búsqueda', () => {
    getMock.mockImplementation(() => new Promise(() => {}));

    FUNService.getSummaryByIdPublic('68001-1-25-0233', { skipErrorLog: true });
    FUNService.getSearch('4', 'Calle 12 # 34/56 & local');

    expect(getMock).toHaveBeenCalledWith(
      '/fun/get/summary/68001-1-25-0233',
      { skipErrorLog: true },
    );
    expect(getMock).toHaveBeenCalledWith('/fun/getsearch/4&Calle%2012%20%23%2034%2F56%20%26%20local');
  });
});

describe('FUNService FUN 5.2 batch create', () => {
  it('posts the batch body as JSON', async () => {
    const { default: http } = await import('../../../shared/api/http-common');
    const body = { fun0Id: 1, professional: { name: 'Ana' }, roles: [{ role: 'ARQUITECTO PROYECTISTA', expirience: null }] };

    FUNService.create_fun52_batch(body);

    expect(http.post).toHaveBeenCalledWith('/fun/fun52/batch', body, { headers: { 'Content-Type': 'application/json' } });
  });
});

describe('FUNService party change log', () => {
  it('requests the selected party section and forwards cancellation', () => {
    const controller = new AbortController();

    FUNService.getPartyChangeLog(42, 'FUN_51', { signal: controller.signal });

    expect(getMock).toHaveBeenCalledWith('/fun/42/party-change-log', {
      params: { section: 'FUN_51' },
      signal: controller.signal,
    });
  });
});

describe('FUNService boundary and sustainable construction change logs', () => {
  it('requests the traditional boundary history of a FUN', () => {
    FUNService.getTraditionalBoundaryChangeLog(5);
    expect(getMock).toHaveBeenCalledWith('/fun/5/traditional-boundary-change-log');
  });

  it('requests the sustainable construction log of a version', () => {
    FUNService.getSustainableConstructionChangeLog(5, 2);
    expect(getMock).toHaveBeenCalledWith('/fun/5/sustainable-construction-change-log', { params: { version: 2 } });
  });
});

describe('FUNService technical boundary batch', () => {
  it('sends the batch as JSON to PUT /fun/fun4technical/batch', () => {
    const payload = {
      fun0Id: 3,
      boundaries: [{ clientId: 'nuevo-1', lindero: 'L1', distancia: '5' }],
      deletedIds: [8],
    };

    FUNService.update_fun4TechnicalBatch(payload);

    expect(putMock).toHaveBeenCalledWith('/fun/fun4technical/batch', payload, {
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

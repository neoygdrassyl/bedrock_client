import { describe, expect, it } from 'vitest';

import { getFun1ForVersion, isInitialIdentificationRadicacion } from './fun_n_1.jsx';

describe('getFun1ForVersion', () => {
  it('selects the requested version regardless of array order and preserves the backend tie-breaker', () => {
    const entries = [
      { id: 30, version: 3 },
      { id: 21, version: 2 },
      { id: 20, version: 2 },
      { id: 10, version: 1 },
    ];

    expect(getFun1ForVersion(entries, 2)).toEqual({ id: 21, version: 2 });
    expect(getFun1ForVersion(entries, '1')).toEqual({ id: 10, version: 1 });
    expect(getFun1ForVersion(entries, 4)).toBeNull();
  });
});

describe('isInitialIdentificationRadicacion', () => {
  it('treats a missing FUN 1 as the initial Radicación', () => {
    expect(isInitialIdentificationRadicacion(null)).toBe(true);
    expect(isInitialIdentificationRadicacion(undefined)).toBe(true);
  });

  it('keeps Radicación open for a row saved by section 0 with only a description', () => {
    expect(isInitialIdentificationRadicacion({
      id: 5, version: 1, description: 'Proyecto', tipo: '', tramite: null, usos: '  ', anex2: null,
    })).toBe(true);
    expect(isInitialIdentificationRadicacion({ id: 5, description: 'Proyecto', anex2: '{"a22":"x"}' })).toBe(true);
  });

  it('locks Radicación once its metadata is registered', () => {
    expect(isInitialIdentificationRadicacion({
      id: 5, tipo: '', anex2: { identificacion: { radicacion: { values: {} } } },
    })).toBe(false);
    expect(isInitialIdentificationRadicacion({
      id: 5, anex2: JSON.stringify({ identificacion: { radicacion: { values: { tipo: 'D' } } } }),
    })).toBe(false);
  });

  it('locks Radicación for a legacy row with identification values but no metadata', () => {
    expect(isInitialIdentificationRadicacion({ id: 5, tipo: 'D', anex2: {} })).toBe(false);
    expect(isInitialIdentificationRadicacion({ id: 5, regla_2: 'Frio', anex2: null })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  ROLE_STATUS, buildBatchRoles, draftOf, metByPostgraduate, postgraduateDegreesText, roleRowState, selectionProblem,
} from './fun52RoleSelection';

const role = (overrides) => ({
  roleCode: 'ARQ_PROY', label: 'ARQUITECTO PROYECTISTA', requiredYears: 2, specificMonths: null,
  specificSource: null, specificExceedsGeneral: false, status: ROLE_STATUS.SIN_REGISTRO, selectable: true, ...overrides,
});
const NO_EXIGE = role({ roleCode: 'OTROS_ESP', label: 'OTROS PROFESIONALES ESPECIALISTAS', requiredYears: null, status: ROLE_STATUS.NO_EXIGE });
const typed = (years, months = '') => ({ years: String(years), months: String(months) });

describe('roleRowState', () => {
  it.each([
    ['equal to the required years', role(), typed(2, 0), 120, ROLE_STATUS.CUMPLE, '', 24],
    ['one month short', role(), typed(1, 11), 120, ROLE_STATUS.NO_CUMPLE, '', 23],
    ['blank for a role that requires years (optional)', role(), typed('', ''), 120, ROLE_STATUS.SIN_REGISTRO, '', null],
    ['blank where none is required', NO_EXIGE, typed('', ''), 120, ROLE_STATUS.NO_EXIGE, '', null],
    ['typed where none is required', NO_EXIGE, typed(3), 120, ROLE_STATUS.NO_EXIGE, '', 36],
    ['above the general experience', role(), typed(5), 48, ROLE_STATUS.CUMPLE, /no puede superar la experiencia general \(4 años\)/, 60],
    ['equal to the general experience', role(), typed(4), 48, ROLE_STATUS.CUMPLE, '', 48],
    ['general experience unknown', role(), typed(40), null, ROLE_STATUS.CUMPLE, '', 480],
    ['above the general one where none is required', NO_EXIGE, typed(1), 6, ROLE_STATUS.NO_EXIGE, /no puede superar/, 12],
  ])('%s', (_case, input, value, general, status, error, months) => {
    const state = roleRowState(input, value, general);
    expect(state.status).toBe(status);
    expect(state.months).toBe(months);
    if (error) expect(state.error).toMatch(error);
    else expect(state.error).toBe('');
  });

  it.each([
    ['months 12', typed(1, 12), /meses deben ser un número entero entre 0 y 11/],
    ['negative years', typed('-1'), /años deben ser un número entero/],
    ['decimal months', typed(1, '1.5'), /meses deben ser un número entero/],
  ])('refuses %s and keeps the registered status', (_case, value, error) => {
    const state = roleRowState(role({ status: ROLE_STATUS.CUMPLE, specificMonths: 30 }), value, 120);
    expect(state).toMatchObject({ status: ROLE_STATUS.CUMPLE, months: null });
    expect(state.error).toMatch(error);
  });

  it('warns, without blocking, when 5.2.9 falls short of the required years', () => {
    const state = roleRowState(role({ status: ROLE_STATUS.NO_CUMPLE, specificMonths: 10 }), typed(0, 10), 120);
    expect(state).toMatchObject({ status: ROLE_STATUS.NO_CUMPLE, error: '', months: 10 });
    expect(state.warning).toMatch(/no alcanza los 2 años que exige el rol\. Se puede añadir; la revisión jurídica lo marcará como RECHAZADO\./);
    expect(roleRowState(role(), typed(2, 0), 120).warning).toBe('');
  });

  it('a role met by postgraduate stays CUMPLE whatever is typed, and 5.2.9 is optional for it', () => {
    const degrees = [{ typeLabel: 'MAESTRÍA', name: 'Maestría en Estructuras', areaLabel: 'Estructuras' }];
    const byDegree = role({ status: ROLE_STATUS.CUMPLE, basis: 'POSTGRADO', postgraduate: { applies: true, degrees } });
    expect(roleRowState(byDegree, typed('', ''), 120)).toMatchObject({ status: ROLE_STATUS.CUMPLE, error: '', warning: '', months: null, byPostgraduate: true });
    expect(roleRowState(byDegree, typed(0, 10), 120)).toMatchObject({ status: ROLE_STATUS.CUMPLE, error: '', warning: '', months: 10 });
    expect(roleRowState(byDegree, typed(5), 120)).toMatchObject({ status: ROLE_STATUS.CUMPLE, months: 60 });
    expect(roleRowState(byDegree, typed(20), 120).error).toMatch(/no puede superar la experiencia general/);
    expect(roleRowState(role({ basis: 'POSTGRADO' }), typed('', ''), 120).error).toBe('', 'a server that sends only the basis');
    expect(postgraduateDegreesText(byDegree)).toBe('MAESTRÍA: Maestría en Estructuras (área Estructuras)');
  });

  it('roles not met by postgraduate: 5.2.9 optional, shortfall warned', () => {
    const notApplying = role({ postgraduate: { applies: false, degrees: [] } });
    expect(roleRowState(notApplying, typed('', ''), 120)).toMatchObject({ status: ROLE_STATUS.SIN_REGISTRO, byPostgraduate: false });
    expect(roleRowState(notApplying, typed('', ''), 120).error).toBe('');
    expect(roleRowState(notApplying, typed(0, 10), 120).status).toBe(ROLE_STATUS.NO_CUMPLE);
    expect(roleRowState(role({ basis: 'EXPERIENCIA', status: ROLE_STATUS.CUMPLE }), typed('', ''), 120).error).toBe('');
    expect(metByPostgraduate(role())).toBe(false);
  });
});

describe('draftOf', () => {
  it('pre-fills 5.2.9 with the registered specific experience', () => {
    expect(draftOf(role({ specificMonths: 40 }))).toEqual({ years: '3', months: '4' });
    expect(draftOf(role({ specificMonths: 0 }))).toEqual({ years: '0', months: '0' });
    expect(draftOf(role())).toEqual({ years: '', months: '' });
  });

});

describe('selectionProblem and buildBatchRoles', () => {
  const GEO = role({ roleCode: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA', requiredYears: 3, specificMonths: 40, status: ROLE_STATUS.CUMPLE });
  const roles = [role(), GEO, NO_EXIGE];

  it('asks for at least one role', () => {
    expect(selectionProblem({}, roles, 120)).toBe('Seleccione al menos un rol.');
  });

  it('lets a role be submitted with 5.2.9 blank, sent as null', () => {
    expect(selectionProblem({ ARQ_PROY: typed(''), GEOTEC: typed(3, 4) }, roles, 120)).toBe('');
    expect(buildBatchRoles({ ARQ_PROY: typed('') }, roles)).toEqual([{ role: 'ARQUITECTO PROYECTISTA', expirience: null }]);
  });

  it('still names the roles whose 5.2.9 exceeds the general experience', () => {
    expect(selectionProblem({ ARQ_PROY: typed(20) }, roles, 120))
      .toBe('Revise la experiencia específica de: ARQUITECTO PROYECTISTA.');
  });

  it('lets a role that falls short of the required years be submitted', () => {
    const selection = { ARQ_PROY: typed(1, 0) };
    expect(selectionProblem(selection, roles, 120)).toBe('');
    expect(buildBatchRoles(selection, roles)).toEqual([{ role: 'ARQUITECTO PROYECTISTA', expirience: 12 }]);
  });

  it('accepts a valid selection and builds the batch roles in catalog order', () => {
    const selection = { OTROS_ESP: typed(''), GEOTEC: typed(3, 4), ARQ_PROY: typed(2, 6) };
    expect(selectionProblem(selection, roles, 120)).toBe('');
    expect(buildBatchRoles(selection, roles)).toEqual([
      { role: 'ARQUITECTO PROYECTISTA', expirience: 30 },
      { role: 'INGENIERO CIVIL GEOTECNISTA', expirience: 40 },
      { role: 'OTROS PROFESIONALES ESPECIALISTAS', expirience: null },
    ]);
  });
});

describe('selection with a role met by postgraduate', () => {
  it('can be submitted with 5.2.9 empty, which is sent as null', () => {
    const byDegree = role({ roleCode: 'DIR_CONSTR', label: 'DIRECTOR DE LA CONSTRUCCION', requiredYears: 3, postgraduate: { applies: true, degrees: [] } });
    const other = role({ roleCode: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA', requiredYears: 5 });
    const selection = { DIR_CONSTR: typed('', '') };
    expect(selectionProblem(selection, [byDegree, other], 120)).toBe('');
    expect(buildBatchRoles(selection, [byDegree, other])).toEqual([{ role: 'DIRECTOR DE LA CONSTRUCCION', expirience: null }]);
    expect(selectionProblem({ ...selection, GEOTEC: typed('', '') }, [byDegree, other], 120)).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import { MISSING, missingDataLines, missingDataOf, roleRequiresExperience } from './professionalMissingData';

const COMPLETE = {
  id: 1, name: 'ANA', surname: 'LOPEZ', role: 'INGENIERO CIVIL GEOTECNISTA', registration: 'A1', registration_date: '2010-01-01',
  registration_certificate_id: 'CV-1', registration_certificate_date: '2026-10-01', expirience: 72,
};

describe('missingDataOf', () => {
  it('a complete row misses nothing', () => {
    expect(missingDataOf(COMPLETE, { postgraduateApplies: false })).toEqual([]);
  });

  it('lists every missing item in display order', () => {
    const row = { ...COMPLETE, registration: ' ', registration_date: null, registration_certificate_date: '', expirience: null };
    expect(missingDataOf(row, { postgraduateApplies: false })).toEqual([
      MISSING.REGISTRATION, MISSING.REGISTRATION_DATE, MISSING.CERTIFICATE, MISSING.EXPERIENCE,
    ]);
  });

  it('judges the certificate as shown: an autofilled one is present, a half one is missing', () => {
    const row = { ...COMPLETE, registration_certificate_id: null, registration_certificate_date: null };
    expect(missingDataOf(row, { certificate: { id: 'CVAD-1', date: '2026-10-01' } })).toEqual([]);
    expect(missingDataOf(row, { certificate: { id: 'CVAD-1', date: '' } })).toEqual([MISSING.CERTIFICATE]);
    expect(missingDataOf(row)).toEqual([MISSING.CERTIFICATE], 'without a shown certificate, the row own');
  });

  it('asks for the specific experience only for roles that require it and without POSTGRADO', () => {
    const empty = { ...COMPLETE, expirience: '' };
    expect(missingDataOf(empty, { postgraduateApplies: false })).toEqual([MISSING.EXPERIENCE]);
    expect(missingDataOf(empty, { postgraduateApplies: true })).toEqual([], 'POSTGRADO excuses it');
    expect(missingDataOf({ ...empty, role: 'ARQUITECTO PROYECTISTA' }, {})).toEqual([], 'the role requires no experience');
    expect(missingDataOf({ ...empty, expirience: 0 }, {})).toEqual([], '0 months is a value');
    expect(roleRequiresExperience('DIRECTOR DE LA CONSTRUCCION')).toBe(true);
    expect(roleRequiresExperience('INGENIERO TOPOGRAFO Y/O TOPOGRAFO')).toBe(false);
    expect(roleRequiresExperience('ROL INVENTADO')).toBe(false);
  });
});

describe('missingDataLines', () => {
  it('one line per affected row: "<ROL> — <NOMBRE>: items"', () => {
    expect(missingDataLines([
      { professional: COMPLETE, missing: [] },
      { professional: { ...COMPLETE, id: 2, name: 'JUAN', surname: '' }, missing: [MISSING.REGISTRATION, MISSING.CERTIFICATE] },
    ])).toEqual([{ id: 2, text: 'INGENIERO CIVIL GEOTECNISTA — JUAN: matrícula, certificado de vigencia' }]);
  });
});

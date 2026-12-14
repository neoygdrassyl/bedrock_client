import { describe, expect, it } from 'vitest';
import { executoryDates, executoryProblems } from './desistedDates';
import { mergeDesistedValues, readDesistedValues, DESISTED_KEY } from './desistedRecord';

describe('executoryDates', () => {
  it('ends the term on the 10th business day after the notification, skipping 1 May', () => {
    expect(executoryDates({ notifiedOn: '2026-04-24', waived: false, waivedOn: '' })).toEqual({
      termEnd: '2026-05-11',
      executoryOn: '2026-05-11',
      issuedOn: '2026-05-12',
    });
  });

  it('uses the waiver date and issues on the next business day', () => {
    const dates = executoryDates({ notifiedOn: '2026-04-24', waived: true, waivedOn: '2026-04-28' });
    expect(dates.executoryOn).toBe('2026-04-28');
    expect(dates.issuedOn).toBe('2026-04-29');
  });

  it('issues on the next business day when the act becomes final before a weekend', () => {
    expect(executoryDates({ notifiedOn: '2026-04-24', waived: true, waivedOn: '2026-05-08' }).issuedOn).toBe('2026-05-11');
  });

  it('computes nothing without the dates', () => {
    expect(executoryDates({ notifiedOn: '', waived: false })).toEqual({ termEnd: '', executoryOn: '', issuedOn: '' });
    expect(executoryDates({ notifiedOn: '2026-04-24', waived: true, waivedOn: '' }).executoryOn).toBe('');
  });
});

describe('executoryProblems', () => {
  const base = { resolutionDate: '2026-04-13', notifiedOn: '2026-04-24', waived: false, waivedOn: '' };

  it('accepts complete dates', () => {
    expect(executoryProblems(base)).toEqual([]);
    expect(executoryProblems({ ...base, waived: true, waivedOn: '2026-04-28' })).toEqual([]);
  });

  it('blocks the document without the resolution date of the system', () => {
    const problems = executoryProblems({ ...base, resolutionDate: '' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/fecha de la resolución/);
  });

  it('requires the notification and, with a waiver, its date', () => {
    expect(executoryProblems({ ...base, notifiedOn: '' })).toEqual(['Ingrese la fecha de notificación.']);
    expect(executoryProblems({ ...base, waived: true })).toEqual(['Ingrese la fecha de renuncia a términos.']);
  });

  it('rejects dates out of order', () => {
    expect(executoryProblems({ ...base, notifiedOn: '2026-04-10' })[0]).toMatch(/anterior a la fecha de la resolución/);
    expect(executoryProblems({ ...base, waived: true, waivedOn: '2026-04-20' })[0]).toMatch(/anterior a la fecha de notificación/);
    expect(executoryProblems({ ...base, waived: true, waivedOn: '2026-05-12' })[0]).toMatch(/posterior al fin de términos \(11 de mayo de 2026\)/);
  });
});

describe('stored values', () => {
  it('keeps the other keys of the resolution and drops a waiver date without a waiver', () => {
    const reso = mergeDesistedValues({ date: '2026-04-13', type: 'X' }, { notifiedOn: '2026-04-24', waived: false, waivedOn: '2026-04-28', signature: 'both', authenticity: 'Copia' });
    expect(reso.date).toBe('2026-04-13');
    expect(reso.type).toBe('X');
    expect(reso[DESISTED_KEY]).toEqual({ notifiedOn: '2026-04-24', waived: false, waivedOn: '', signature: 'both', authenticity: 'Copia' });
  });

  it('ignores values that are not valid', () => {
    expect(readDesistedValues({ [DESISTED_KEY]: { notifiedOn: 'x', waived: 'yes', signature: 'other', authenticity: 1 } }))
      .toEqual({ notifiedOn: '', waived: false, waivedOn: '', signature: '', authenticity: 'Original' });
    expect(readDesistedValues(undefined).authenticity).toBe('Original');
  });
});

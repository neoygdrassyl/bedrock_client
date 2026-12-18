import { describe, expect, test } from 'vitest';
import {
  OBSERVATIONS_LAYOUT,
  collapseRepeatedPeriods,
  layoutObservationLines,
  normalizeObservationText,
  paginateLines,
  wrapTextByWidth,
} from './checklistObservationsLayout';

// 1pt per character keeps the expectations readable.
const measure = (text) => text.length;

describe('collapseRepeatedPeriods', () => {
  test('turns ".." into "." and keeps ellipses', () => {
    expect(collapseRepeatedPeriods('1. Planos.. 2. Memoria.')).toBe('1. Planos. 2. Memoria.');
    expect(collapseRepeatedPeriods('Pendiente...')).toBe('Pendiente...');
    expect(collapseRepeatedPeriods(undefined)).toBe('');
  });

  test('normalizeObservationText also removes carriage returns and tabs', () => {
    expect(normalizeObservationText('a..\r\nb\tc\rd')).toBe('a.\nb c\nd');
  });
});

describe('wrapTextByWidth', () => {
  test('wraps greedily by measured width and keeps explicit line breaks', () => {
    expect(wrapTextByWidth('uno dos tres cuatro\n\ncinco', 10, measure)).toEqual(['uno dos', 'tres', 'cuatro', '', 'cinco']);
  });

  test('breaks a word wider than the box by characters', () => {
    expect(wrapTextByWidth('ab abcdefghij', 4, measure)).toEqual(['ab', 'abcd', 'efgh', 'ij']);
  });

  test('returns one empty line for blank text', () => {
    expect(wrapTextByWidth(' ', 10, measure)).toEqual(['']);
  });
});

describe('layoutObservationLines (2022 template box)', () => {
  const box = OBSERVATIONS_LAYOUT.template2022;
  const lines = (n) => Array.from({ length: n }, (_, i) => `l${i + 1}`);
  const lowestBaseline = ({ step, fitted }) => box.topY - (fitted.length - 1) * step;

  test('keeps the default step when up to 9 lines fit', () => {
    const result = layoutObservationLines(lines(9), box);
    expect(result).toMatchObject({ step: box.step, overflow: [] });
    expect(lowestBaseline(result)).toBeGreaterThanOrEqual(box.minY);
  });

  test('tightens the step for 10–12 lines without passing the footer', () => {
    const result = layoutObservationLines(lines(12), box);
    expect(result.fitted).toHaveLength(12);
    expect(result.overflow).toEqual([]);
    expect(result.step).toBeGreaterThanOrEqual(box.minStep);
    expect(result.step).toBeLessThan(box.step);
    expect(lowestBaseline(result)).toBeGreaterThanOrEqual(box.minY - 1e-6);
  });

  test('moves what does not fit at the minimum step to the overflow', () => {
    const result = layoutObservationLines(lines(20), box);
    expect(result.step).toBe(box.minStep);
    expect(result.fitted).toEqual(lines(12));
    expect(result.overflow).toEqual(lines(20).slice(12));
    expect(lowestBaseline(result)).toBeGreaterThanOrEqual(box.minY);
  });
});

test('paginateLines splits the overflow into pages', () => {
  expect(paginateLines(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
  expect(paginateLines([], 2)).toEqual([]);
});

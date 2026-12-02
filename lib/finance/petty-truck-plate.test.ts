import { describe, expect, test } from 'bun:test';
import { hasTrailer, splitPlate, withTail } from './petty-truck-plate';

describe('splitPlate (master stores head-tail as one string)', () => {
  test('head and tail with province', () =>
    expect(splitPlate('สบ.73-1758-สบ.72-9199')).toEqual({ head: 'สบ.73-1758', tail: 'สบ.72-9199' }));
  test('tail typed without province', () =>
    expect(splitPlate('สบ.73-1758-73-0280')).toEqual({ head: 'สบ.73-1758', tail: '73-0280' }));
  test('a mixer has no tail', () =>
    expect(splitPlate('สบ.71-1325')).toEqual({ head: 'สบ.71-1325', tail: null }));
  test('empty', () => expect(splitPlate(null)).toEqual({ head: '', tail: null }));
});

describe('withTail', () => {
  test('swaps the tail, keeps the head', () =>
    expect(withTail('สบ.73-1758-สบ.72-9199', ' สบ.73-0280 ')).toBe('สบ.73-1758-สบ.73-0280'));
  test('adds a tail to a head-only plate', () =>
    expect(withTail('สบ.73-1758', '73-0280')).toBe('สบ.73-1758-73-0280'));
  test('an empty tail leaves only the head', () =>
    expect(withTail('สบ.73-1758-สบ.72-9199', '')).toBe('สบ.73-1758'));
});

describe('hasTrailer', () => {
  test('plate with a tail', () => expect(hasTrailer('MC-0008', 'กท.69-3022-กท.69-3019')).toBe(true));
  test('tractor code without a tail in master', () => expect(hasTrailer('T-0241', 'สบ.73-1758')).toBe(true));
  test('mixer', () => expect(hasTrailer('TH1093', 'สบ.71-1325')).toBe(false));
  test('ME is not M', () => expect(hasTrailer('ME-0001', 'สบ.71-1325')).toBe(false));
});

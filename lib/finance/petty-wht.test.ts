import { describe, expect, test } from 'bun:test';
import { netAmount, payeeWarning, restoreWht, whtAmountOf, whtBaseProblem, whtFromRate, whtProblem } from './petty-wht';

describe('หัก ณ ที่จ่าย (ข้อ 12–13 ผู้ใช้สั่ง 7/11/2026)', () => {
  test('ปุ่มช่วย 1%/3% และยอดโอนจริง', () => {
    expect(whtFromRate(1640, 0.03)).toBe(49.2);
    expect(whtFromRate(1640, 0.01)).toBe(16.4);
    expect(netAmount(1640, 49.2)).toBe(1590.8);
    expect(netAmount(1640, null)).toBe(1640);
  });
  test('ตรวจยอดหัก', () => {
    expect(whtProblem('', 100)).toBeNull();
    expect(whtProblem('abc', 100)).toContain('ตัวเลข');
    expect(whtProblem('-1', 100)).toContain('ตัวเลข');
    expect(whtProblem('101', 100)).toContain('เกินยอดใบ');
    expect(whtProblem('30', 100)).toBeNull();
  });
  test('เตือนเจ้าที่จ่ายบ่อยเกิน 1,000/เดือน', () => {
    const info = { payee_name: 'ร้านชั่งดี', month: '2026-11', total: 900, count: 2, threshold: 1000 };
    expect(payeeWarning(info, 50, 0)).toBeNull();
    expect(payeeWarning(info, 200, 0)).toBe('เจ้านี้เดือนนี้จ่ายไปแล้ว 900.00 บาท (2 ใบ) รวมใบนี้ 1,100.00 เกิน 1,000.00 จะหัก ณ ที่จ่ายหรือไม่ก็ได้');
    expect(payeeWarning(info, 200, 33)).toContain('ใส่หัก ณ ที่จ่ายไว้แล้ว');
    expect(payeeWarning(null, 200, 0)).toBeNull();
  });
});

describe('ยอดก่อนหัก ณ ที่จ่าย + อัตรา', () => {
  test('ยอดหัก = ยอดก่อนหัก × อัตรา', () => {
    expect(whtAmountOf('1640', 0.03)).toBe(49.2);
    expect(whtAmountOf(1000, 0.01)).toBe(10);
    expect(whtAmountOf('', 0.03)).toBe(0);
    expect(whtAmountOf('1000', null)).toBe(0);
    expect(whtAmountOf('abc', 0.03)).toBe(0);
  });
  test('ตรวจยอดก่อนหัก', () => {
    expect(whtBaseProblem('', 100, null)).toBeNull();
    expect(whtBaseProblem('0', 100, null)).toBeNull();
    expect(whtBaseProblem('abc', 100, 0.03)).toContain('ตัวเลข');
    expect(whtBaseProblem('-5', 100, 0.03)).toContain('ตัวเลข');
    expect(whtBaseProblem('100.01', 100, 0.03)).toBe('ยอดก่อนหักเกินยอดใบ');
    expect(whtBaseProblem('100', 100, null)).toBe('เลือก 1% หรือ 3%');
    expect(whtBaseProblem('100', 100, 0.01)).toBeNull();
    expect(whtBaseProblem('100', 100)).toBeNull();
  });
  test('เปิดใบแก้: ใบใหม่คืน base/rate จาก detail', () => {
    expect(restoreWht({ amount: 2000, wht_amount: 15, detail: { wht_base: 1500, wht_rate: 0.01 } })).toEqual({ base: '1500.00', rate: 0.01, legacyAmount: 0 });
  });
  test('ใบเก่า: ยอดหักตรงอัตรา → base = ยอดใบ + เลือกอัตรา', () => {
    expect(restoreWht({ amount: 1640, wht_amount: 49.2, detail: {} })).toEqual({ base: '1640.00', rate: 0.03, legacyAmount: 0 });
    expect(restoreWht({ amount: 1640, wht_amount: 16.4 })).toEqual({ base: '1640.00', rate: 0.01, legacyAmount: 0 });
  });
  test('ใบเก่า: ยอดหักไม่ตรงอัตรา → ไม่เลือกอัตรา เก็บยอดเดิมไว้', () => {
    expect(restoreWht({ amount: 1640, wht_amount: 30 })).toEqual({ base: '1640.00', rate: null, legacyAmount: 30 });
  });
  test('ไม่มีหัก = ว่าง', () => {
    expect(restoreWht({ amount: 1640, wht_amount: 0 })).toEqual({ base: '', rate: null, legacyAmount: 0 });
    expect(restoreWht({ amount: 1640 })).toEqual({ base: '', rate: null, legacyAmount: 0 });
  });
});

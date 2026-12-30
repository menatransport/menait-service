import { describe, expect, test } from 'bun:test';
import { fundLabel, fundLabelWithHolder, fundPlaceWithHolder } from './petty-fund-label';

describe('fundLabel', () => {
  test('สาขาและแผนกที่รู้จัก อ่านเป็นภาษาคน', () =>
    expect(fundLabel({ branch_code: '03', division_code: 'B02' })).toBe('วงเงินสดย่อย - ลาดกระบัง - ยานยนต์'));
  test('บัญชี/จป./บุคคล ตามรายการของการเงิน', () => {
    expect(fundLabel({ branch_code: '02', division_code: 'A04' })).toBe('วงเงินสดย่อย - สระบุรี - บัญชี');
    expect(fundLabel({ branch_code: '03', division_code: 'B04' })).toBe('วงเงินสดย่อย - ลาดกระบัง - จป.');
    expect(fundLabel({ branch_code: '01', division_code: 'A03' })).toBe('วงเงินสดย่อย - กรุงเทพฯ - บุคคล');
  });
  test('สาขา/แผนกที่ไม่รู้ชื่อ ไม่เดา ใช้รหัส', () =>
    expect(fundLabel({ branch_code: '09', division_code: 'Z9' })).toBe('วงเงินสดย่อย - สาขา 09 - Z9'));
});

describe('fundLabelWithHolder', () => {
  test('มีชื่อผู้ถือเงินต่อท้าย', () =>
    expect(fundLabelWithHolder({ branch_code: '03', division_code: 'B02', holder_name: 'ณรงค์กรณ์', holder_employee_id: '670108' }))
      .toBe('วงเงินสดย่อย - ลาดกระบัง - ยานยนต์ · ณรงค์กรณ์'));
  test('ไม่มีชื่อใช้รหัสพนักงาน', () =>
    expect(fundLabelWithHolder({ branch_code: '03', division_code: 'A01', holder_name: null, holder_employee_id: '990099' }))
      .toBe('วงเงินสดย่อย - ลาดกระบัง - บริหาร · 990099'));
});

describe('fundPlaceWithHolder — ค่าในช่องที่ป้ายเขียนว่าวงเงินสดย่อยแล้ว (ผู้ใช้สั่ง 29/10/2026)', () => {
  test('ไม่ขึ้นต้นด้วย "วงเงินสดย่อย - "', () =>
    expect(fundPlaceWithHolder({ branch_code: '03', division_code: 'B02', holder_name: 'เสถียรพงษ์ ชะเอมจันทร์' }))
      .toBe('ลาดกระบัง - ยานยนต์ · เสถียรพงษ์ ชะเอมจันทร์'));
  test('ไม่มีผู้ถือเงิน = แค่สาขา - ฝ่าย', () =>
    expect(fundPlaceWithHolder({ branch_code: '02', division_code: 'B02' })).toBe('สระบุรี - ยานยนต์'));
});

describe('วงที่ผูกแผนกผู้เบิก (ศลบ ยานยนต์ แยก 2 วง 30/12/2026)', () => {
  test('ต่อชื่อแผนกในวงเล็บ ตัดคำว่าแผนก', () =>
    expect(fundLabel({ branch_code: '03', division_code: 'B02', claimer_department_name: 'แผนกควบคุมสภาพยานยนต์' }))
      .toBe('วงเงินสดย่อย - ลาดกระบัง - ยานยนต์ (ควบคุมสภาพยานยนต์)'));
  test('ไม่ผูกแผนก = ชื่อเดิม', () =>
    expect(fundLabel({ branch_code: '03', division_code: 'B02', claimer_department_name: null }))
      .toBe('วงเงินสดย่อย - ลาดกระบัง - ยานยนต์'));
});

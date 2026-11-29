import { describe, expect, test } from 'bun:test';
import type { PettyBalance, PettyFund } from '@/app/finance/types-petty';
import { fundSummaryRows, grandTotals, holderSummaryRows, type FundSummaryRow } from './petty-funds';

const funds: PettyFund[] = [
  { id: 1, branch_code: '03', division_code: 'B02', holder_employee_id: '670108', holder_name: 'ณรงค์กรณ์ อัจฉริยญาติ', fund_limit: 10000, is_active: true },
  { id: 3, branch_code: '03', division_code: 'A01', holder_employee_id: '990099', holder_name: null, fund_limit: 5000, is_active: true },
  { id: 4, branch_code: '02', division_code: 'B01', holder_employee_id: '111111', holder_name: 'สมศรี', fund_limit: null, is_active: false },
];
const balances: Record<number, PettyBalance> = {
  1: { fund_id: 1, holder_employee_id: '670108', advance_outstanding: 12200, petty_committed: 1763, available: 10437, fund_limit: 10000 },
  3: { fund_id: 3, holder_employee_id: '990099', advance_outstanding: 0, petty_committed: 500, available: -500, fund_limit: 5000 },
};

describe('fundSummaryRows — หน้าสรุปยอดกองทุนของการเงิน', () => {
  const rows = fundSummaryRows(funds, balances);
  test('หนึ่งแถวต่อกองทุน เรียงสาขา-ดิวิชัน', () =>
    expect(rows.map(r => `${r.branch_code}-${r.division_code}`)).toEqual(['02-B01', '03-A01', '03-B02']));
  test('ชื่อผู้ถือเงิน ไม่มีก็รหัส', () => {
    expect(rows.find(r => r.id === 1)?.holder).toBe('ณรงค์กรณ์ อัจฉริยญาติ');
    expect(rows.find(r => r.id === 3)?.holder).toBe('990099');
  });
  test('ยอดจาก balance และธงติดลบ', () => {
    const a01 = rows.find(r => r.id === 3)!;
    expect(a01.available).toBe(-500);
    expect(a01.negative).toBe(true);
    expect(rows.find(r => r.id === 1)?.negative).toBe(false);
  });
  test('กองทุนที่ยังไม่มี balance ขึ้นเป็น null ไม่พัง', () => {
    const closed = rows.find(r => r.id === 4)!;
    expect(closed.available).toBeNull();
    expect(closed.is_active).toBe(false);
  });
  test('รวมทั้งหมดเฉพาะกองทุนที่มีตัวเลข', () =>
    expect(grandTotals(rows)).toEqual({ advance_outstanding: 12200, petty_committed: 2263, available: 9937 }));
});

describe('holderSummaryRows — สรุปรายเจ้าของเงินสด', () => {
  const row = (o: Partial<FundSummaryRow>): FundSummaryRow => ({
    id: 1, branch_code: '03', division_code: 'B02', holder: 'เสถียรพงษ์', holder_employee_id: '690189',
    fund_limit: 50000, is_active: true, advance_outstanding: 0, petty_committed: 0, available: 0, negative: false, ...o,
  });
  test('left in limit = limit − not yet returned (Advance not used)', () => {
    const [h] = holderSummaryRows([row({ petty_committed: 10935, advance_outstanding: 0, available: -10935 })]);
    expect([h.fund_limit, h.petty_committed, h.left_in_limit, h.available]).toEqual([50000, 10935, 39065, -10935]);
    expect(h.negative).toBe(false);
  });
  test('one holder with two funds is summed', () => {
    const out = holderSummaryRows([row({}), row({ id: 2, branch_code: '02', fund_limit: 30000, petty_committed: 620 })]);
    expect(out).toHaveLength(1);
    expect(out[0].funds).toEqual(['03 · B02', '02 · B02']);
    expect(out[0].left_in_limit).toBe(79380);
  });
  test('closed funds are left out', () => expect(holderSummaryRows([row({ is_active: false })])).toEqual([]));
  test('missing balance counts as 0', () =>
    expect(holderSummaryRows([row({ petty_committed: null, advance_outstanding: null, available: null })])[0].left_in_limit).toBe(50000));
  test('smallest share left first, not smallest baht', () => {
    const out = holderSummaryRows([row({ id: 4, holder: 'ณชญาดา', holder_employee_id: '630039', fund_limit: 10000 }), row({ petty_committed: 25000 })]);
    expect(out.map(h => h.holder_employee_id)).toEqual(['690189', '630039']);
  });
  test('least left first', () => {
    const out = holderSummaryRows([row({}), row({ id: 3, holder: 'นวรัตน์', holder_employee_id: '680179', fund_limit: 30000, petty_committed: 620 })]);
    expect(out.map(h => h.holder_employee_id)).toEqual(['680179', '690189']);
  });
});

describe('คงเหลือไม่เกินวงเงิน (UAT 29/11/2026)', () => {
  test('ใช้ fund_money จาก BE ถ้ามี ไม่งั้นใช้ advance_outstanding', () => {
    const f = [{ id: 11, branch_code: '02', division_code: 'A04', holder_employee_id: '600181', holder_name: 'ศิวพร', fund_limit: 60000, is_active: true }] as never;
    const capped = fundSummaryRows(f, { 11: { fund_id: 11, holder_employee_id: '600181', advance_outstanding: 220000, fund_money: 60000, petty_committed: 498, available: 59502, fund_limit: 60000 } });
    expect(capped[0].advance_outstanding).toBe(60000);
    const old = fundSummaryRows(f, { 11: { fund_id: 11, holder_employee_id: '600181', advance_outstanding: 2000, petty_committed: 0, available: 2000, fund_limit: 60000 } });
    expect(old[0].advance_outstanding).toBe(2000);
  });
});

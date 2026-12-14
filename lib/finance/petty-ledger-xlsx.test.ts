import { describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import type { PettyClaim, PettyExpenseType } from '@/app/finance/types-petty';
import type { RoundWithClaims } from './petty-round-export';
import { LEDGER_HEADERS, LEDGER_WIDTHS, ledgerLines, ledgerPeriod, ledgerXlsxBuffer, sheetName, useDateText } from './petty-ledger-xlsx';

const types = [{ code: 'WEIGH', name_th: 'ค่าชั่งน้ำหนัก' }, { code: 'TOLL', name_th: 'ค่าทางด่วน' }] as PettyExpenseType[];
const claim = (over: Partial<PettyClaim>): PettyClaim => ({
  id: 1, form_id: 'LB-B02-2612-002', fund_id: 1, expense_type: 'WEIGH', expense_date: '2026-12-02', cost_center: '3B02',
  payee_name: 'ประยูร', amount: 520, wht_amount: 0, dd_no: 'LBDD1', items: [], detail: {}, created_by: '680001',
  created_by_name: 'สมชาย ใจดี', debt_doc_no: null, ...over,
}) as unknown as PettyClaim;
const round = (claims: PettyClaim[]): RoundWithClaims => ({
  id: 10, batch_no: 'LB-B02-2612-B1', fund_id: 1, branch_code: 'LB', division_code: 'B02', holder_name: 'หวาน',
  status: 'CLEAR_PENDING', submitted_at: '2026-12-03T03:00:00Z', claims,
}) as unknown as RoundWithClaims;

describe('ledgerLines', () => {
  test('เรียงตามวันที่แล้วเลขที่ ใส่ประเภท ผู้รับ หมายเหตุหนี้ · ก่อนหัก/W/H/จ่ายสุทธิ', () => {
    const lines = ledgerLines([
      claim({ form_id: 'B', expense_date: '2026-12-02' }),
      claim({ form_id: 'A', expense_date: '2026-12-02', expense_type: 'TOLL', payee_name: null, wht_amount: 5, debt_doc_no: 'D-1' }),
      claim({ form_id: 'C', expense_date: '2026-12-01', amount: '10.005' as never }),
    ], types);
    expect(lines.map(l => l.formId)).toEqual(['C', 'A', 'B']);
    expect(lines[1].item.startsWith('ค่าทางด่วน')).toBe(true);
    expect(lines[1].item).not.toContain('จ่ายให้');
    expect(lines[2].item).toContain('จ่ายให้ ประยูร');
    expect(lines[1].note).toBe('รับสภาพหนี้ D-1');
    expect([lines[1].gross, lines[1].wht, lines[1].amount]).toEqual([520, 5, 515]);
    expect(lines[0].amount).toBe(10.01);
    expect(lines[0].requester).toBe('สมชาย ใจดี');
    expect(lines[0].ccCode).toBe('3B02');
  });
});

describe('ledgerPeriod', () => {
  test('ช่วงวันที่ของใบในรอบ', () => {
    expect(ledgerPeriod([])).toBe('');
    expect(ledgerPeriod([{ expense_date: '2026-12-02' }])).toBe('รอบ 02.12.26');
    expect(ledgerPeriod([{ expense_date: '2026-12-03' }, { expense_date: '2026-12-01' }])).toBe('รอบ 01-03.12.26');
    expect(ledgerPeriod([{ expense_date: '2026-11-30' }, { expense_date: '2026-12-01' }])).toBe('รอบ 30.11.26-01.12.26');
  });
  test('ชื่อชีตตัดอักขระต้องห้ามและยาวไม่เกิน 31', () => {
    expect(sheetName('a/b:c?d*e[f]')).toBe('a-b-c-d-e-f-');
    expect(sheetName('x'.repeat(40))).toHaveLength(31);
  });
});

describe('useDateText', () => {
  const base = { expense_date: '2026-12-05', period_from: null, period_to: null, items: [] };
  test('วันเดียว / หลายวันใน cell เดียว / คิดจากแถว / ไม่มีอะไรใช้วันที่ค่าใช้จ่าย', () => {
    expect(useDateText({ ...base, period_from: '2026-12-01', period_to: '2026-12-01' })).toBe('01/12/26');
    expect(useDateText({ ...base, period_from: '2026-12-01', period_to: '2026-12-03' })).toBe('01/12/26 - 03/12/26');
    expect(useDateText({ ...base, items: [{ event_date: '2026-12-04' }, { event_date: '2026-12-02' }] as never })).toBe('02/12/26 - 04/12/26');
    expect(useDateText(base)).toBe('05/12/26');
  });
});

describe('ledgerXlsxBuffer', () => {
  test('ชีตละรอบ หัวตาราง สูตรยอดเหลือ แถวรวม วงเงิน', async () => {
    const buf = await ledgerXlsxBuffer([round([claim({}), claim({ form_id: 'LB-B02-2612-001', amount: 100 })])], types, [{ id: 1, fund_limit: 20000 }] as never);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet('LB-B02-2612-B1')!;
    expect(LEDGER_WIDTHS).toHaveLength(LEDGER_HEADERS.length);
    expect(ws.getRow(5).getCell(1).value).toBe('เลขที่');
    expect(ws.getCell('B3').value).toBe('LB-B02-2612-B1');
    expect(ws.getCell('A8').value).toBe('LB-B02-2612-001');
    expect(ws.getCell('L8').value).toBe(null);
    expect(ws.getCell('M8').value).toBe(100);
    expect(ws.getCell('N8').value).toBe(0);
    expect(ws.getRow(5).getCell(12).value).toBe('รับ');
    expect(ws.getCell('E8').value).toBeInstanceOf(Date);
    expect(ws.getCell('E8').numFmt).toBe('dd/mm/yy');
    expect(ws.getCell('O8').value).toBe(100);
    expect(ws.getRow(5).getCell(15).value).toBe('จ่ายสุทธิ');
    expect(ws.getRow(5).getCell(4).value).toBe('วันที่ขอเบิก');
    expect(ws.getRow(5).getCell(5).value).toBe('วันที่ใช้จริง');
    expect(ws.getRow(5).getCell(6).value).toBe('ผู้ขอเบิก');
    expect((ws.getCell('P9').value as { formula: string }).formula).toBe('P8+L9-O9');
    expect(ws.getCell('G10').value).toBe('รวม');
    expect((ws.getCell('O10').value as { formula: string }).formula).toBe('SUM(O6:O9)');
    expect(ws.getCell('O14').value).toBe(20000);
  });
});

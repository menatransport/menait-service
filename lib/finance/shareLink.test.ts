import { describe, expect, test } from 'bun:test';
import { approvalLink, approvalMessage, clearApprovalLink, clearApprovalMessage } from './shareLink';

const detail = { form_id: 'ADV-2569-0001', request: { amount: 12345.5, purpose: 'ค่าเดินทาง\nไปสระบุรี' } };

describe('shareLink', () => {
  test('approvalLink builds deep link and trims trailing slash', () => {
    expect(approvalLink('https://x.test/', 'ADV-1')).toBe('https://x.test/finance/approvals?doc=ADV-1');
  });
  test('message format and amount', () => {
    const m = approvalMessage(detail, 'https://x.test/l');
    expect(m).toBe('ขออนุมัติเบิกเงิน Advance ADV-2569-0001\nจำนวน 12,345.50 บาท\nเพื่อ ค่าเดินทาง\nไปสระบุรี\nhttps://x.test/l');
  });
  test('missing purpose/amount', () => {
    expect(approvalMessage({ form_id: 'A', request: { amount: null, purpose: null } }, 'L')).toBe('ขออนุมัติเบิกเงิน Advance A\nจำนวน - บาท\nเพื่อ -\nL');
  });
  test('clear approval: link opens the clear tab, message says who it waits for', () => {
    expect(clearApprovalLink('https://x.test/', 'ADV-1')).toBe('https://x.test/finance/approvals?tab=clear&doc=ADV-1');
    const d = {
      form_id: 'ADV-1', requester: { name: 'สมชาย ใจดี' }, request: { purpose: 'ค่าวัสดุ' },
      fin: { amount_paid: 93600, amount_actual: 100306, settle_amount: -6706 },
      clear_approval: { step: 5, total_steps: 5, approvers: [{ name: 'สมหญิง รักงาน' }] },
    };
    expect(clearApprovalMessage(d, 'L')).toBe('ติดตามอนุมัติเคลียร์เงิน Advance ADV-1\nรอ สมหญิง รักงาน อนุมัติ (ขั้น 5/5)\nผู้เบิก สมชาย ใจดี\nเพื่อ ค่าวัสดุ\nยอดเบิก 93,600.00 บาท\nใช้จริง 100,306.00 บาท (เบิกเพิ่ม 6,706.00 บาท)\nL');
  });
  test('clear approval: old BE without approvers, exact spend', () => {
    const m = clearApprovalMessage({ form_id: 'A', requester: { name: null }, request: { purpose: null },
      fin: { amount_paid: 100, amount_actual: 100, settle_amount: 0 }, clear_approval: { step: 1, total_steps: 1 } }, 'L');
    expect(m).toBe('ติดตามอนุมัติเคลียร์เงิน Advance A\nรออนุมัติ\nผู้เบิก -\nเพื่อ -\nยอดเบิก 100.00 บาท\nใช้จริง 100.00 บาท\nL');
  });
});

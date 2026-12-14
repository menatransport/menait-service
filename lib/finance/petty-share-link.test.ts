import { describe, expect, test } from 'bun:test';
import { pettyApprovalLink, pettyApprovalMessage, pettyShareStep } from './petty-share-link';

describe('petty share link', () => {
  test('only the two waiting statuses get a link', () => {
    expect(pettyShareStep('PENDING_HEAD')).toBe('head');
    expect(pettyShareStep('PENDING_DIV_MGR')).toBe('head');
    expect(pettyShareStep('PENDING_PATH_EXEC')).toBe('head');
    expect(pettyShareStep('PENDING_APPROVAL')).toBe('holder');
    expect(pettyShareStep('APPROVED')).toBeNull();
    expect(pettyShareStep('RETURNED')).toBeNull();
  });
  test('head goes to the head page, holder to the approvals page', () => {
    expect(pettyApprovalLink('https://x.test/', 'PC-1', 'head')).toBe('https://x.test/finance/petty/clear?doc=PC-1');
    expect(pettyApprovalLink('https://x.test', 'PC-1', 'holder')).toBe('https://x.test/finance/petty/approvals?doc=PC-1');
  });
  test('message', () => {
    const m = pettyApprovalMessage({ form_id: 'PC-1', amount: 1640, payee_name: 'ร้าน A' }, 'ค่าชั่งน้ำหนัก', 'head', 'L');
    expect(m).toBe('ขออนุมัติเบิกเงินสดย่อย PC-1\nประเภท ค่าชั่งน้ำหนัก\nจ่ายให้ ร้าน A\nจำนวน 1,640.00 บาท\nL');
    expect(pettyApprovalMessage({ form_id: 'PC-1', amount: null, payee_name: null }, null, 'holder', 'L'))
      .toBe('ขออนุมัติจ่ายเงินสดย่อย PC-1\nประเภท -\nจ่ายให้ -\nจำนวน - บาท\nL');
  });
});

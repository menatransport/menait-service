import { describe, expect, test } from 'bun:test';
import { latestReturnRemark } from './returnInfo';

describe('latestReturnRemark', () => {
  test('none', () => expect(latestReturnRemark([])).toBe(''));
  test('null safe', () => expect(latestReturnRemark(null)).toBe(''));
  test('ignores other actions', () =>
    expect(latestReturnRemark([{ action: 'VOUCHER', remark: 'x', created_at: '2026-10-01' }])).toBe(''));
  test('takes the latest RETURN', () =>
    expect(latestReturnRemark([
      { action: 'RETURN', remark: 'เก่า', created_at: '2026-10-01T10:00:00' },
      { action: 'RETURN', remark: 'ใหม่', created_at: '2026-10-03T10:00:00' },
      { action: 'RESUBMIT', remark: null, created_at: '2026-10-04T10:00:00' },
    ])).toBe('ใหม่'));
  test('list order breaks ties', () =>
    expect(latestReturnRemark([
      { action: 'RETURN', remark: 'a', created_at: null },
      { action: 'RETURN', remark: 'b', created_at: null },
    ])).toBe('b'));
});

describe('ส่งกลับให้ผู้เบิกจากหลายทาง (01/12/2026)', () => {
  const { returnBannerTitle } = require('./returnInfo');
  test('ดึงกลับเอง / ผู้อนุมัติตีกลับ ก็นับเป็นเหตุผลล่าสุด', () => {
    const logs = [
      { action: 'RETURN', remark: 'บัญชี', created_at: '2026-12-01T01:00:00' },
      { action: 'APPROVER_RETURN', remark: 'แนบใบเสนอราคา', created_at: '2026-12-01T02:00:00', action_by_name: 'หัวหน้า ก' },
    ];
    expect(latestReturnRemark(logs)).toBe('แนบใบเสนอราคา');
    expect(returnBannerTitle(logs)).toBe('ผู้อนุมัติตีกลับให้แก้ไข (หัวหน้า ก)');
    expect(returnBannerTitle([{ action: 'WITHDRAW', remark: null, created_at: null }])).toBe('ดึงกลับมาแก้ไข');
    expect(returnBannerTitle([{ action: 'RETURN', remark: 'x', created_at: null }])).toBe('บัญชีตีกลับให้แก้ไข');
  });
});

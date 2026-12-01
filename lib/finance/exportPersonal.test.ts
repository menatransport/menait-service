import { describe, expect, test } from 'bun:test';
import { splitSettle, toPersonalRows } from './export';
import type { AdvanceItem } from '@/app/finance/types';

const item = (settle: number | null, actual: number | null): AdvanceItem => ({
  form_id: 'ADV-2612-001', submission_id: 1, created_at: '2026-12-01T02:00:00Z', status_approve: 'Approved',
  status: 'CLOSED', status_label: 'ปิดแล้ว', overdue: false,
  requester: { employee_id: 'E1', name: 'สมชาย', department: 'ปฏิบัติการ', site: null, site_code: null },
  request: { purpose: 'ค่าน้ำมัน', amount: 1000, use_date: '2026-12-03' },
  fin: { amount_paid: 1000, amount_actual: actual, settle_amount: settle } as AdvanceItem['fin'],
});

describe('Excel ผู้เบิก/ผู้อนุมัติ', () => {
  test('แยกเบิกเพิ่มกับคืนบริษัทเป็นเลขบวก', () => {
    expect(splitSettle(200)).toEqual({ extra: 0, refund: 200 });
    expect(splitSettle(-150)).toEqual({ extra: 150, refund: 0 });
    expect(splitSettle(null)).toEqual({ extra: null, refund: null });
  });
  test('แถวของผู้เบิกไม่มีชื่อ/แผนก ของผู้อนุมัติมี', () => {
    const [mine] = toPersonalRows([item(-150, 1150)], false);
    expect(mine['ยอดใช้จริง']).toBe(1150);
    expect(mine['ต้องเบิกเพิ่ม']).toBe(150);
    expect(mine['ต้องคืนบริษัท']).toBe(0);
    expect('ผู้เบิก' in mine).toBe(false);
    const [team] = toPersonalRows([item(200, 800)], true);
    expect(team['ผู้เบิก']).toBe('สมชาย');
    expect(team['ต้องคืนบริษัท']).toBe(200);
  });
});

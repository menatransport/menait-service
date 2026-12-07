import { describe, expect, test } from 'bun:test';
import { headerItemRows } from './petty-header-items';

const base = { receipt_no: null, expense_date: '2026-12-07', amount: 0 };

describe('headerItemRows', () => {
  test('TOLL: route, reason, truck, driver from header', () => {
    const rows = headerItemRows({
      ...base, expense_type: 'TOLL', amount: 90,
      detail: { route_from: 'บางพระ 2', route_to: 'โป่ง 3', reason: 'ส่งสินค้า', driver: 'สิทธิพงษ์', receipt_no: 'R-1' },
      items: [{ event_date: '2026-11-30', truck_code: 'MC-102', truck_plate: 'สบ.72-5629', qty: 1, rate: 90, amount: 90, driver_name: 'สิทธิพงษ์' }],
    });
    expect(rows).toEqual([{ line: 1, date: '2026-11-30', ref: 'R-1', title: 'ค่าทางด่วน บางพระ 2 → โป่ง 3', note: 'ส่งสินค้า',
      truck: 'MC-102 · สบ.72-5629', person: 'สิทธิพงษ์', amount: 90 }]);
  });

  test('TRAVEL: service · leg + route, traveller, extra toll row', () => {
    const rows = headerItemRows({
      ...base, expense_type: 'TRAVEL', amount: 605,
      detail: { service: 'Taxi', leg: 'ขากลับ', route_from: 'Cpac', route_to: 'อู่', payee_name: 'ปรีดา\t\t', reason: 'รับรถ' },
      items: [
        { event_date: '2026-12-03', qty: 1, rate: 575, amount: 575 },
        { event_date: '2026-12-03', qty: 1, rate: 30, amount: 30, remark: 'ค่าทางด่วน' },
      ],
    });
    expect(rows[0]).toMatchObject({ title: 'Taxi · ขากลับ: Cpac → อู่', person: 'ปรีดา', note: 'รับรถ', amount: 575 });
    expect(rows[1]).toMatchObject({ line: 2, title: 'ค่าทางด่วน', person: null, note: null, amount: 30 });
  });

  test('no item rows → one row from header amount', () => {
    const rows = headerItemRows({ ...base, expense_type: 'TOLL', amount: 50, detail: { event_date: '2026-12-01' }, items: [] });
    expect(rows).toEqual([{ line: 1, date: '2026-12-01', ref: null, title: 'ค่าทางด่วน', note: null, truck: null, person: null, amount: 50 }]);
  });
});

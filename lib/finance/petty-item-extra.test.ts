import { describe, expect, test } from 'bun:test';
import type { PettyClaim, PettyClaimItem } from '@/app/finance/types-petty';
import { claimItemRows, expandTollRows, flattenItem, headerWithoutItemKeys, isLegacyHeaderClaim, packItem } from './petty-item-extra';
import { claimTotal } from './petty-items';
import { claimPayload, nextItem } from './petty-spec';
import { editPrefill, itemDraftsFrom } from './petty-edit';

const item = (over: Partial<PettyClaimItem> = {}): PettyClaimItem => ({
  event_date: '2026-12-08', truck_code: 'T-0277', truck_plate: '73-3556', ref_no: 'R1', qty: 1, rate: 50, amount: 50,
  remark: null, driver_name: 'สมชาย', driver_role: 'พจส.', ...over,
});
const ROUTE = { route_from: 'ดินแดง', route_to: 'บางนา', reason: 'ส่งงานด่วน' };

describe('packItem', () => {
  test('non-column fields go into extra, blanks dropped', () => {
    const out = packItem({ event_date: '2026-12-08', rate: '50', route_from: ' ดินแดง ', route_to: '', reason: 'ส่งงาน', truck: 'x' });
    expect(out).toEqual({ event_date: '2026-12-08', rate: '50', extra: { route_from: 'ดินแดง', reason: 'ส่งงาน' } } as never);
  });

  test('a row with only columns has no extra', () => {
    expect(packItem({ event_date: '2026-12-08', rate: 50, ref_no: 'A' })).toEqual({ event_date: '2026-12-08', rate: 50, ref_no: 'A' });
  });

  test('ids from an existing claim are not sent back as extra', () => {
    expect(packItem({ id: 9, line_no: 1, amount: 50, rate: 50, event_date: '2026-12-08' })).toEqual({ rate: 50, event_date: '2026-12-08' });
  });
});

describe('flattenItem', () => {
  test('extra fields come up beside the columns, columns win', () => {
    const flat = flattenItem({ ...item(), extra: { ...ROUTE, ref_no: 'ignored' } });
    expect(flat.route_from).toBe('ดินแดง');
    expect(flat.ref_no).toBe('R1');
    expect('extra' in flat).toBe(false);
  });

  test('pack(flatten(x)) keeps the route', () => {
    const back = packItem(flattenItem({ ...item(), extra: ROUTE }));
    expect(back.extra).toEqual(ROUTE);
  });
});

describe('claimItemRows', () => {
  const claim = (over: Partial<PettyClaim>) =>
    ({ expense_type: 'TOLL', detail: {}, items: [], ...over }) as Pick<PettyClaim, 'items' | 'detail' | 'expense_type'>;

  test('new multi-row claim: each row has its own route', () => {
    const rows = claimItemRows(claim({ items: [item({ extra: ROUTE }), item({ extra: { ...ROUTE, route_to: 'บางพลี' } })] }));
    expect(rows.map(r => r.route_to)).toEqual(['บางนา', 'บางพลี']);
  });

  test('old header claim borrows the route from detail', () => {
    const c = claim({ detail: { ...ROUTE, payee_name: 'x' }, items: [item()] });
    expect(isLegacyHeaderClaim(c)).toBe(true);
    expect(claimItemRows(c)[0]).toMatchObject(ROUTE);
  });

  test('old travel claim: toll row folds back into the trip row, receipt on the first row', () => {
    const c = claim({
      expense_type: 'TRAVEL',
      detail: { ...ROUTE, service: 'Grab', leg: 'ขาไป', receipt_no: 'RC-9', dept: 'HR' },
      items: [item({ ref_no: 'TRIP1', rate: 200, amount: 200 }), item({ remark: 'ค่าทางด่วน', rate: 50, amount: 50 })],
    });
    const rows = claimItemRows(c);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ service: 'Grab', leg: 'ขาไป', dept: 'HR', receipt_no: 'RC-9', rate: 200, toll_amount: 50, amount: 250 });
  });

  test('new travel claim: each trip keeps its own toll', () => {
    const trip = (rate: number, extra: Record<string, string>) => item({ rate, amount: rate, remark: null, extra });
    const toll = (rate: number) => item({ rate, amount: rate, remark: 'ค่าทางด่วน', ref_no: null, extra: ROUTE });
    const rows = claimItemRows(claim({ expense_type: 'TRAVEL', items: [trip(200, ROUTE), toll(50), trip(120, ROUTE), toll(30)] }));
    expect(rows.map(r => [r.rate, r.toll_amount, r.amount])).toEqual([[200, 50, 250], [120, 30, 150]]);
  });

  test('toll claims are never folded', () => {
    const rows = claimItemRows(claim({ items: [item({ extra: ROUTE }), item({ remark: 'ค่าทางด่วน', extra: ROUTE })] }));
    expect(rows).toHaveLength(2);
  });

  test('a claim of another type is untouched', () => {
    const c = claim({ expense_type: 'WEIGH', items: [item()] });
    expect(isLegacyHeaderClaim(c)).toBe(false);
    expect(claimItemRows(c)[0]).toEqual(item());
  });
});

describe('editing an old returned toll claim', () => {
  const old = {
    expense_type: 'TOLL', expense_date: '2026-12-08', fund_id: 1, cost_center: '3B02', dd_no: null, wht_amount: 0,
    payee_name: 'x', receipt_no: 'R1', driver_employee_id: null, driver_name: 'สมชาย',
    detail: { ...ROUTE, toll_amount: '', payee_name: 'x', payment_method: 'โอนเงิน' },
    items: [item()],
  } as unknown as PettyClaim;

  test('rows carry the route, header drops it', () => {
    const p = editPrefill(old);
    expect(p.rows[0]).toMatchObject(ROUTE);
    expect(p.header.route_from).toBeUndefined();
    expect(p.header.payment_method).toBe('โอนเงิน');
  });

  test('payload sends the route per row in extra', () => {
    const body = claimPayload({ expense_type: 'TOLL' }, itemDraftsFrom(old));
    expect((body.items[0] as { extra?: unknown }).extra).toEqual(ROUTE);
  });

  test('headerWithoutItemKeys keeps the payee fields', () => {
    expect(headerWithoutItemKeys({ route_from: 'a', leg: 'b', payee_name: 'x' })).toEqual({ payee_name: 'x' });
  });
});

describe('nextItem', () => {
  const tollSpec = {
    item_based: true,
    item_fields: [
      { key: 'event_date', label: 'วันที่', type: 'date', required: true },
      { key: 'truck', label: 'รถ', type: 'truck', required: true },
      { key: 'driver_role', label: 'ประเภทคนขับ', type: 'select', default: 'พจส.' },
      { key: 'driver_name', label: 'คนขับ', type: 'text', required: true },
      { key: 'route_from', label: 'ขึ้นด่าน', type: 'text', required: true },
      { key: 'rate', label: 'จำนวนเงิน', type: 'money', required: true },
    ],
  };
  const prev = { event_date: '2026-12-08', truck_code: 'T-0277', truck_plate: '73-3556', fleet: 'Mixer L',
    driver_role: 'พจร.', driver_name: 'สมชาย', driver_code: 'MTM1', route_from: 'ดินแดง', rate: 50 };

  test('toll: new row copies date, truck and driver but not the route or amount', () => {
    const row = nextItem(tollSpec, prev);
    expect(row).toMatchObject({ event_date: '2026-12-08', truck_code: 'T-0277', fleet: 'Mixer L', driver_role: 'พจร.', driver_name: 'สมชาย' });
    expect(row.route_from).toBe('');
    expect(row.rate).toBe('');
  });

  test('types without a route add a blank row as before', () => {
    const general = { item_based: true, item_fields: [{ key: 'event_date', label: 'วันที่', type: 'date' }, { key: 'rate', label: 'ราคา', type: 'money' }] };
    expect(nextItem(general, prev)).toEqual({ qty: 1, event_date: '', rate: '' } as never);
  });
});

describe('travel toll field', () => {
  test('a trip with a toll is sent as two lines; total counts both', () => {
    const row = { event_date: '2026-12-08', rate: '200', toll_amount: '50', ref_no: 'TRIP1', receipt_no: 'RC1', ...ROUTE };
    const lines = expandTollRows([row]);
    expect(lines).toHaveLength(2);
    expect(lines[0].toll_amount).toBeUndefined();
    expect(lines[1]).toMatchObject({ rate: 50, remark: 'ค่าทางด่วน', ref_no: null, route_from: 'ดินแดง' });
    expect(claimTotal([row])).toBe(250);
    const body = claimPayload({}, [row]);
    expect(body.items.map(i => (i as { extra?: Record<string, string> }).extra?.toll_amount)).toEqual([undefined, undefined]);
    expect(body.items[0]).toMatchObject({ extra: { ...ROUTE, receipt_no: 'RC1' } });
  });

  test('no toll = one line', () => {
    expect(expandTollRows([{ rate: '200', toll_amount: '' }])).toHaveLength(1);
  });
});

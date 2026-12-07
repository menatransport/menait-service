import type { PettyClaim } from '@/app/finance/types-petty';

/** แถวตาราง "รายการค่าใช้จ่าย" ของประเภทกรอกหัวใบ (ค่าทางด่วน / ค่าเดินทาง) — ดูอย่างเดียว */
export type HeaderItemRow = {
  line: number;
  date: string | null;
  ref: string | null;
  title: string;
  note: string | null;
  truck: string | null;
  person: string | null;
  amount: number;
};

const text = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v == null ? '' : String(v).trim();
  return s || null;
};

const route = (from: string | null, to: string | null) => (from || to ? `${from ?? '-'} → ${to ?? '-'}` : null);

/**
 * ใบประเภทไม่ใช่รายการ (item_based=false) เก็บช่องไว้ที่หัวใบ (detail) และ BE สร้างแถวรายการให้ 1 แถว
 * (+ แถว "ค่าทางด่วน" ถ้าค่าเดินทางมี toll_amount) — รวมสองที่ให้เป็นตารางแบบค่าใช้จ่ายทั่วไป (ผู้ใช้สั่ง 7/12/2026)
 */
export function headerItemRows(claim: Pick<PettyClaim, 'expense_type' | 'detail' | 'items' | 'receipt_no' | 'expense_date' | 'amount'>): HeaderItemRow[] {
  const d = claim.detail ?? {};
  const toll = claim.expense_type === 'TOLL';
  const path = route(text(d.route_from), text(d.route_to));
  const mainTitle = toll
    ? (path ? `ค่าทางด่วน ${path}` : 'ค่าทางด่วน')
    : [[text(d.service), text(d.leg)].filter(Boolean).join(' · '), path].filter(Boolean).join(': ') || 'ค่าเดินทาง';
  const headTruck = [text(d.truck_code), text(d.truck_plate)].filter(Boolean).join(' · ') || null;
  const headPerson = text(d.driver) ?? (toll ? null : text(d.payee_name));
  const headRef = text(d.receipt_no) ?? text(d.ref_no) ?? text(claim.receipt_no);

  const items = claim.items?.length ? claim.items : [{ event_date: text(d.event_date) ?? claim.expense_date, qty: 1, rate: claim.amount, amount: claim.amount }];
  return items.map((it, i) => {
    const first = i === 0;
    const truck = [text(it.truck_code), text(it.truck_plate)].filter(Boolean).join(' · ') || (first ? headTruck : null);
    return {
      line: i + 1,
      date: text(it.event_date) ?? text(d.event_date),
      ref: text(it.ref_no) ?? (first ? headRef : null),
      title: first ? mainTitle : (text(it.remark) ?? 'รายการเพิ่ม'),
      note: first ? text(d.reason) : null,
      truck,
      person: text(it.driver_name) ?? (first ? headPerson : null),
      amount: Number(it.amount ?? 0),
    };
  });
}

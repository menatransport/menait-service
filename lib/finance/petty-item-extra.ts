import type { PettyClaim, PettyClaimItem } from '@/app/finance/types-petty';
import type { PettyItemDraft } from './petty-items';

/**
 * ค่าทางด่วน / ค่าเดินทางคนขับ กรอกได้หลายแถว (Bew 8/12/2026)
 * ช่องของแถวที่ไม่มีคอลัมน์ใน fin_petty_claim_items (ขึ้นด่าน ลงด่าน เหตุที่ใช้ บริการ เที่ยว เลขที่ใบเสร็จของค่าเดินทาง)
 * ส่งไป BE ใน `item.extra` · ฟอร์ม/ตาราง/ใบพิมพ์ใช้แถวแบน (ช่องทั้งหมดอยู่ชั้นเดียว) แปลงที่ไฟล์นี้ที่เดียว
 */

/** คอลัมน์จริงของแถวรายการ (schemas ClaimItemIn) — ช่องอื่นของแถวลง extra */
export const ITEM_COLUMNS = [
  'event_date', 'truck_code', 'truck_plate', 'truck_type', 'ref_no', 'qty', 'rate', 'remark',
  'driver_name', 'driver_role', 'tire_position', 'fleet', 'driver_code',
] as const;
const COLUMN_SET = new Set<string>(ITEM_COLUMNS);
/** ค่าทางด่วนที่รวมในแถวค่าเดินทาง (ดู expandTollRows) */
const TOLL_KEY = 'toll_amount';
export const TOLL_REMARK = 'ค่าทางด่วน';
/** ช่องของ BE/ฟอร์มที่ไม่ใช่ข้อมูลของแถว ไม่ส่งไปใน extra */
const NOT_EXTRA = new Set(['id', 'line_no', 'amount', 'extra', 'truck', TOLL_KEY]);

/**
 * ค่าเดินทางที่รวมค่าทางด่วน: ช่อง toll_amount ต่อแถว (Bew 8/12/2026 "แยก field แบบเดิม")
 * BE ไม่มีช่องนี้ — ตอนส่งแตกเป็นแถว "ค่าทางด่วน" ต่อท้ายแถวนั้น (แบบเดียวกับใบเก่า) · ตอนอ่านรวมกลับเป็นแถวเดียว
 */
const num = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};

/** แถวแบนที่มีค่าทางด่วน → แถวหลัก + แถว "ค่าทางด่วน" (ยกวันที่ เส้นทาง ผู้ใช้ จากแถวหลัก · ไม่ยกเลขอ้างอิง/ใบเสร็จ) */
export function expandTollRows<T extends Record<string, unknown>>(rows: readonly T[]): T[] {
  return rows.flatMap(row => {
    const toll = num(row[TOLL_KEY]);
    const { [TOLL_KEY]: _toll, ...main } = row;
    if (!(toll > 0)) return [main as T];
    return [main as T, { ...main, qty: 1, rate: toll, ref_no: null, receipt_no: null, remark: TOLL_REMARK } as unknown as T];
  });
}

/** แถว "ค่าทางด่วน" ที่ต่อท้ายแถวเที่ยว → รวมกลับเป็นช่องค่าทางด่วนของแถวนั้น (amount = ค่าเดินทาง + ค่าทางด่วน) */
function mergeTollRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const prev = out[out.length - 1];
    if (prev && text(row.remark) === TOLL_REMARK && !text(prev.remark) && !num(prev[TOLL_KEY])) {
      out[out.length - 1] = { ...prev, [TOLL_KEY]: num(row.rate), amount: num(prev.amount) + num(row.amount) };
      continue;
    }
    out.push(row);
  }
  return out;
}

/** ใบเก่า (เปิดก่อน 8/12/2026) เก็บช่องเหล่านี้ที่หัวใบ — ตรงกับ LEGACY_ITEM_KEYS ของ BE petty_validate */
export const LEGACY_ITEM_KEYS = ['route_from', 'route_to', 'reason', 'service', 'leg', 'dept'] as const;


type Row = PettyItemDraft & Record<string, unknown>;
type ExtraItem = Partial<PettyClaimItem> & { extra?: Record<string, unknown> | null };

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v).replace(/\s+/g, ' ').trim());

/** แถวแบนจากฟอร์ม → แถวที่ส่ง BE: คอลัมน์จริง + extra (ช่องว่างไม่ส่ง · ไม่มีเลย = ไม่มี extra) */
export function packItem(row: Record<string, unknown>): Row {
  const out: Record<string, unknown> = {};
  const extra: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    if (COLUMN_SET.has(key)) { out[key] = value; continue; }
    if (NOT_EXTRA.has(key)) continue;
    const v = text(value);
    if (v) extra[key] = v;
  }
  if (Object.keys(extra).length) out.extra = extra;
  return out as Row;
}

/** แถวที่ BE ส่งมา → แถวแบน (ช่องใน extra ขึ้นมาอยู่ชั้นเดียวกับคอลัมน์ · คอลัมน์ชนะเสมอ) */
export function flattenItem<T extends ExtraItem>(item: T): T & Record<string, unknown> {
  const { extra, ...rest } = item;
  const out: Record<string, unknown> = { ...rest };
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (out[key] === undefined || out[key] === null || out[key] === '') out[key] = value;
  }
  return out as T & Record<string, unknown>;
}

/** ใบเก่า = ไม่มีแถวไหนมี extra แต่หัวใบมีเส้นทาง/เหตุผล */
export function isLegacyHeaderClaim(claim: Pick<PettyClaim, 'detail'> & { items: readonly ExtraItem[] }): boolean {
  const d = claim.detail ?? {};
  const hasHeaderRoute = LEGACY_ITEM_KEYS.some(k => text(d[k]) !== '');
  return hasHeaderRoute && !(claim.items ?? []).some(i => Object.keys(i.extra ?? {}).length > 0);
}

/**
 * แถวของใบสำหรับตาราง ใบพิมพ์ และฟอร์มแก้ใบ — แบนเสมอ
 * ค่าเดินทาง: แถว "ค่าทางด่วน" รวมกลับเป็นช่องค่าทางด่วนของแถวก่อนหน้า
 * ใบเก่า: ยืมเส้นทาง/เหตุผล/บริการ/เที่ยว/แผนกจากหัวใบลงทุกแถว · เลขที่ใบเสร็จของค่าเดินทางอยู่แถวแรก
 */
export function claimItemRows<T extends ExtraItem>(claim: Pick<PettyClaim, 'detail' | 'expense_type'> & { items: T[] }): (T & Record<string, unknown>)[] {
  const travel = claim.expense_type === 'TRAVEL';
  const flat = (claim.items ?? []).map(i => flattenItem(i));
  const rows = travel ? mergeTollRows(flat) : flat;
  if (!isLegacyHeaderClaim(claim)) return rows;
  const d = claim.detail ?? {};
  const fromHeader: Record<string, string> = {};
  for (const k of LEGACY_ITEM_KEYS) if (text(d[k])) fromHeader[k] = text(d[k]);
  return rows.map((row, index) => {
    const out: Record<string, unknown> = { ...fromHeader, ...row };
    if (travel && index === 0 && text(d.receipt_no) && !text(row.receipt_no)) out.receipt_no = text(d.receipt_no);
    return out as T & Record<string, unknown>;
  });
}

/** หัวใบของใบเก่าตอนเปิดแก้: ช่องที่ย้ายไปอยู่ต่อแถวแล้วไม่ต้องเก็บซ้ำที่หัวใบ */
export function headerWithoutItemKeys(header: Record<string, unknown>): Record<string, unknown> {
  const drop = new Set<string>([...LEGACY_ITEM_KEYS, 'toll_amount', 'toll_receipt_no']);
  return Object.fromEntries(Object.entries(header).filter(([k]) => !drop.has(k)));
}

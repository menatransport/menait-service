import type { PettySpec, PettySpecAttachment, PettySpecField } from '@/app/finance/types-petty';
import type { PettyItemDraft } from '@/lib/finance/petty-items';
import { expandTollRows, packItem } from '@/lib/finance/petty-item-extra';

export function isItemBased(spec: PettySpec | null | undefined): boolean {
  return spec?.item_based === true;
}

export function headerFields(spec: PettySpec | null | undefined): PettySpecField[] {
  return spec?.header_fields ?? [];
}

export function itemFields(spec: PettySpec | null | undefined): PettySpecField[] {
  return spec?.item_fields ?? [];
}

/** ช่องนี้ใช้กับแถวนี้ไหม — spec `when` (ประเภทรถ มีเฉพาะผู้ใช้ที่ไม่ใช่พนักงาน 14/12/2026) · ไม่ตั้ง = ใช้เสมอ */
export function fieldApplies(field: PettySpecField, row: Record<string, unknown>): boolean {
  if (!field.when) return true;
  return !field.when.not_in.includes(String(row[field.when.key] ?? '').trim());
}

/** ช่องหัวใบที่ใช้กับใบนี้ตอนนี้ — `when` ของหัวใบดูค่าช่องอื่นในหัวใบ (เลขบัตรผู้รับเงิน เมื่อผู้รับเงินเป็นบุคคล 14/12/2026) */
export function headerFieldsFor(spec: PettySpec | null | undefined, header: Record<string, unknown>): PettySpecField[] {
  return headerFields(spec).filter(f => fieldApplies(f, header));
}

/** ค่าหัวใบของช่องที่ไม่ใช้แล้ว (เปลี่ยนผู้รับเงินเป็นนิติบุคคลทีหลัง) ล้างทิ้งก่อนส่ง */
export function dropInapplicableHeader(spec: PettySpec | null | undefined, header: Record<string, unknown>): Record<string, unknown> {
  const out = { ...header };
  for (const field of headerFields(spec)) if (!fieldApplies(field, header)) delete out[field.key];
  return out;
}

/** ช่องที่ไม่ใช้กับแถว (เปลี่ยนเป็นพนักงานทีหลัง) ล้างค่าทิ้งก่อนส่ง ไม่ให้ค่าค้างลงใบ */
export function dropInapplicable(spec: PettySpec | null | undefined, row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  for (const field of itemFields(spec)) if (!fieldApplies(field, row)) delete out[field.key];
  return out;
}

/**
 * ประเภทที่แถวรายการผูกกับรถ (ช่องรถบังคับ เช่น ค่าชั่ง ยาง ซ่อม) → ปุ่ม "เพิ่มหลายคัน" วางรหัสรถรวดเดียว
 * ช่องรถไม่บังคับ (ค่าใช้จ่ายทั่วไป "รถ (ถ้ามี)") หรือไม่มีช่องรถ → "เพิ่มหลายรายการ" แถวธรรมดา (ผู้ใช้สั่ง 25/11/2026)
 */
export function addsByTruck(spec: PettySpec | null | undefined): boolean {
  return itemFields(spec).some(f => f.key === 'truck' && f.required === true);
}

/** ช่องรถของแถว: บังคับ หรือ spec ตั้ง show (รถที่เกี่ยวข้อง ของค่าเดินทาง) · ค่าใช้จ่ายทั่วไป "รถ (ถ้ามี)" ซ่อน (25/11/2026) */
export function itemTruckField(spec: PettySpec | null | undefined): PettySpecField | undefined {
  return itemFields(spec).find(f => f.key === 'truck' && (f.required === true || f.show === true));
}

/** ช่องที่แถวใหม่ยกมาจากแถวก่อน — ค่าทางด่วน/ค่าเดินทาง วิ่งหลายด่าน/หลายเที่ยวมักวันเดียว รถคันเดียว คนเดิม (Bew 8/12/2026)
 *  เฉพาะประเภทที่แถวมีเส้นทาง (route_from) · ประเภทอื่นเพิ่มแถวเปล่าเหมือนเดิม */
const CARRY_KEYS = ['event_date', 'truck_code', 'truck_plate', 'truck_type', 'truck_class', 'fleet', 'driver_role', 'driver_name', 'driver_code', 'service', 'dept'];
export function nextItem(spec: PettySpec | null | undefined, prev?: Record<string, unknown>): PettyItemDraft & Record<string, unknown> {
  const row = blankItem(spec);
  if (!prev || !itemFields(spec).some(f => f.key === 'route_from')) return row;
  for (const key of CARRY_KEYS) {
    const v = prev[key];
    if (v !== undefined && v !== null && v !== '') row[key] = v;
  }
  return row;
}

export function requiredAttachments(spec: PettySpec | null | undefined): PettySpecAttachment[] {
  return (spec?.attachments ?? []).filter(a => a.required === true);
}

/**
 * หมวดไฟล์ที่เป็นของเจ้าของเงินสด แนบตอนอนุมัติจ่าย ไม่ใช่ของคนเปิดใบ (flow v2: จ่ายเงินแล้วแนบสลิปแล้วอนุมัติในจังหวะเดียว)
 * spec ทุกประเภทติ๊ก `transfer` ว่าบังคับ — บังคับก่อนอนุมัติ แต่ตอนเปิดใบคนเปิดใบยังไม่มีสลิป
 * หน้าเปิดใบ หน้าใบ และการ์ดหน้าอนุมัติ อ่านรายการนี้ที่เดียวกัน
 */
export const HOLDER_ATTACHMENTS = ['transfer'] as const;

export function isHolderAttachment(key: string): boolean {
  return (HOLDER_ATTACHMENTS as readonly string[]).includes(key);
}

/** ไฟล์บังคับที่คนเปิดใบต้องแนบก่อนส่ง = หมวดบังคับทั้งหมด ยกเว้นของเจ้าของเงินสด (แนบมาด้วยได้ แต่ไม่บังคับ) */
export function requiredAtCreate(spec: PettySpec | null | undefined): PettySpecAttachment[] {
  return requiredAttachments(spec).filter(a => !isHolderAttachment(a.key));
}

/** ข้อความบอกคนเปิดใบว่ายังขาดไฟล์ไหน — null = ไฟล์ครบพอส่งได้ */
export function missingAtCreate(spec: PettySpec | null | undefined, counts: Record<string, number>): string | null {
  const missing = requiredAtCreate(spec).find(a => !((counts[a.key] ?? 0) > 0));
  return missing ? `ยังไม่แนบ ${missing.label}` : null;
}

/** แถวเปล่าตาม spec — ช่อง `truck` แตกเป็น truck_code/truck_plate เพราะด่านซ้ำเข้มใช้ทั้งคู่เป็นคีย์ */
export function blankItem(spec: PettySpec | null | undefined): PettyItemDraft & Record<string, unknown> {
  const row: Record<string, unknown> = { qty: 1 };
  for (const field of itemFields(spec)) {
    if (field.key === 'truck') { row.truck_code = ''; row.truck_plate = ''; continue; }
    // ประเภทที่ให้กรอกจำนวนเอง (ยางนับเป็นเส้น) เริ่มที่ 1 ไม่ใช่ช่องว่าง · ช่องที่ spec ตั้ง default (พจส./พจร.) เริ่มที่ค่านั้น
    row[field.key] = field.key === 'qty' ? 1 : (field.default ?? '');
  }
  return row as PettyItemDraft & Record<string, unknown>;
}

/** หัวใบเปล่าตาม spec — วันที่ขอเบิก + ช่องที่ spec ตั้งค่าตั้งต้นไว้ */
export function blankHeader(spec: PettySpec | null | undefined, today: string): Record<string, unknown> {
  const header: Record<string, unknown> = { expense_date: today };
  for (const field of headerFields(spec)) if (field.default !== undefined) header[field.key] = field.default;
  return header;
}

/** payload ที่ส่งไป BFF — ไม่มี amount และไม่มี created_by (BE คำนวณ / BFF เติมจาก session) */
export function claimPayload(
  form: Record<string, unknown>,
  items: readonly PettyItemDraft[],
): Record<string, unknown> & { items: PettyItemDraft[] } {
  const { amount: _amount, created_by: _createdBy, ...rest } = form;
  // ช่องที่ไม่มีคอลัมน์ (ขึ้นด่าน/ลงด่าน ฯลฯ) ห่อลง item.extra
  // ค่าเดินทางที่มีค่าทางด่วนแตกเป็นแถว "ค่าทางด่วน" ต่อท้าย
  const rows = items.filter(i => String(i.rate ?? '').trim() !== '') as (PettyItemDraft & Record<string, unknown>)[];
  return { ...rest, items: expandTollRows(rows).map(packItem) };
}

/** พารามิเตอร์เตือนซ้ำขณะกรอกของแถวหนึ่ง · null = ยังไม่พอจะเช็ก
 *  ต้องมีวันที่ และมีรถหรือเลขอ้างอิง — ใบทั่วไปส่วนใหญ่ไม่มีรถ BE เทียบด้วย เลขที่บิล + จ่ายให้ */
export function dupCheckParams(expenseType: string, row: Record<string, unknown>, payeeName: unknown) {
  const date = String(row.event_date ?? '');
  const code = String(row.truck_code ?? '');
  const ref = String(row.ref_no ?? '').trim();
  if (!expenseType || !date || (!code && !ref)) return null;
  return { expense_type: expenseType, event_date: date, truck_code: code, truck_plate: String(row.truck_plate ?? ''),
    ref_no: ref, payee_name: String(payeeName ?? '').trim() };
}

/** ประเภทยอดเดียว: หัวใบกลายเป็นรายการลูกหนึ่งแถว ตารางเดียวจึงรองรับทั้งสองแบบ */
export function singleItemFrom(form: Record<string, unknown>): PettyItemDraft {
  return {
    event_date: String(form.event_date ?? ''),
    truck_code: (form.truck_code as string) ?? null,
    truck_plate: (form.truck_plate as string) ?? null,
    // ค่าทางด่วนใช้เลขที่ใบเสร็จ ค่าเดินทางใช้ Trip Code — ทั้งคู่ลงช่องเดียวกันของรายการ
    ref_no: ((form.ref_no ?? form.receipt_no) as string) ?? null,
    qty: 1,
    rate: form.rate as number,
    remark: (form.remark as string) ?? null,
    // ฟลีท/คนขับของหัวใบ (ค่าทางด่วน ค่าเดินทาง) ลงแถวรายการด้วย จะได้ออกรายงานฟลีทได้ทุกประเภท (7/11/2026)
    fleet: (form.fleet as string) ?? null,
    driver_code: (form.driver_code as string) ?? null,
    // พจส./พจร. กับชื่อคนขับของหัวใบลงแถวด้วย — รหัสใบสำคัญจ่ายและรายงานอ่านจากแถว ไม่ให้แถวกับหัวใบขัดกัน (16/11/2026)
    driver_role: (form.driver_role as string) || null,
    driver_name: ((form.driver ?? form.driver_name) as string) || null,
  };
}

/** หน่วยนับบนใบสำคัญจ่าย: ตั้งใน spec.print.unit · ไม่ตั้ง = รายการรถนับ "คัน" · ใบเดี่ยวนับ "เที่ยว" */
export function printUnit(spec: PettySpec | null | undefined): string {
  const set = spec?.print?.unit?.trim();
  if (set) return set;
  return isItemBased(spec) ? 'คัน' : 'เที่ยว';
}

/** รายการของใบที่กรอกยอดเดียว: แถวหลัก + แถว "ค่าทางด่วน" เมื่อกรอกมาด้วย (REQUIREMENT §3.5 รวมในใบเดียว) */
export function itemsFrom(form: Record<string, unknown>): PettyItemDraft[] {
  const main = singleItemFrom(form);
  const toll = Number(form.toll_amount ?? 0);
  if (!(toll > 0)) return [main];
  return [main, { ...main, ref_no: (form.toll_receipt_no as string) ?? null, rate: toll, remark: 'ค่าทางด่วน' }];
}

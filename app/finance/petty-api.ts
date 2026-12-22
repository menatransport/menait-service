import { itemDraftsFrom } from '@/lib/finance/petty-edit';
import { expandTollRows, packItem } from '@/lib/finance/petty-item-extra';
import type { PettyBalance, PettyCancelAlerts, PettyClaim, PettyExpenseType, PettyFund, PettyRound } from './types-petty';
import { roundDuplicateText, type RoundDocField, type RoundDupField } from '@/lib/finance/petty-worklist';
import { fetchAllClaimPages } from '@/lib/finance/petty-type-filter';
import { uniqueFileName } from '@/lib/finance/status';
import { uploadDirect } from '@/lib/upload-client';
import type { PayeeMonth } from '@/lib/finance/petty-wht';
import { fetchJson } from './api';

export const getExpenseTypes = () =>
  fetchJson<PettyExpenseType[]>('/api/finance/petty/expense-types');

export const getFunds = (includeInactive = false) =>
  fetchJson<PettyFund[]>(`/api/finance/petty/funds${includeInactive ? '?active=false' : ''}`);

export const getBalance = (fundId: number) =>
  fetchJson<PettyBalance>(`/api/finance/petty/funds/${fundId}/balance`);

export type ClaimPage = { total: number; items: PettyClaim[] };

export function listClaims(params: Record<string, string | undefined>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  return fetchJson<ClaimPage>(`/api/finance/petty/claims?${qs.toString()}`);
}

/** ใบทุกหน้าของมุมมองนั้น (BE ให้ทีละไม่เกิน 200) — กรองประเภทในเครื่องได้ครบ ไม่ใช่แค่ 200 ใบแรก · เพดาน 10 หน้า */
export function listAllClaims(params: Record<string, string | undefined>, maxPages = 10) {
  return fetchAllClaimPages(
    (offset, limit) => listClaims({ ...params, limit: String(limit), offset: String(offset) }), 200, maxPages);
}

export const getClaim = (formId: string) =>
  fetchJson<PettyClaim>(`/api/finance/petty/claims/${encodeURIComponent(formId)}`);

export const createClaim = (body: Record<string, unknown>) =>
  fetchJson<PettyClaim>('/api/finance/petty/claims', { method: 'POST', body: JSON.stringify(body) });

export const updateClaim = (formId: string, body: Record<string, unknown>) =>
  fetchJson<PettyClaim>(`/api/finance/petty/claims/${encodeURIComponent(formId)}`,
    { method: 'PUT', body: JSON.stringify(body) });

/** flow v2: อนุมัติ = จ่าย (ส่งวันที่จ่ายมาด้วย) · dd / debt-doc = เจ้าของเงินสดใส่เลข DD / เลขรับสภาพหนี้ หลังจ่าย ก่อนรวมรอบ
 *  head-approve = หัวหน้าของผู้ขอเบิกอนุมัติก่อนโอน (flow v3) · ตีกลับขั้นหัวหน้าใช้ return เหมือนกัน */
export type PettyAction = 'approve' | 'return' | 'review' | 'dd' | 'debt-doc' | 'head-approve' | 'cancel' | 'wht';

export const postAction = (formId: string, action: PettyAction, body: Record<string, unknown> = {}) =>
  fetchJson<PettyClaim>(`/api/finance/petty/claims/${encodeURIComponent(formId)}/${action}`,
    { method: 'POST', body: JSON.stringify(body) });

/** ใบที่ยกเลิกหลังถึงบัญชี 30 วันล่าสุด (ฝ่ายบัญชีเท่านั้น) · แจ้งอย่างเดียว ไม่มีรับทราบ */
export const getCancelAlerts = () => fetchJson<PettyCancelAlerts>('/api/finance/petty/cancel-alerts');

/** ส่งใบเดิมกลับเข้าคิวโดยไม่แก้รายการ — ใช้หลังแนบเอกสารที่ขาด (ตีกลับผู้เบิก → ผู้อนุมัติ · บัญชีตีกลับ → บัญชี) */
export function resubmitClaim(claim: PettyClaim) {
  const items = expandTollRows(itemDraftsFrom(claim)).map(packItem);
  return updateClaim(claim.form_id, {
    fund_id: claim.fund_id, expense_type: claim.expense_type, expense_date: claim.expense_date,
    driver_employee_id: claim.driver_employee_id, driver_name: claim.driver_name, payee_name: claim.payee_name,
    detail: claim.detail ?? {}, dd_no: claim.dd_no, receipt_no: claim.receipt_no,
    wht_applicable: claim.wht_applicable ?? false, wht_amount: claim.wht_amount ?? 0, cost_center: claim.cost_center ?? null,
    expense_code: claim.expense_code ?? null, items,
  });
}

// ---- รอบส่งเคลียร์ ----

/** view: mine = รอบของกองทุนที่ฉันถือ · clear = รอบที่ฉันอนุมัติเคลียร์ได้ · clear_history = รอบที่ฉันตัดสินไปแล้ว
 *  · all = ทุกรอบ (บัญชี/การเงิน) */
export function listRounds(view: 'mine' | 'clear' | 'clear_history' | 'all', status?: string, limit?: number) {
  const qs = new URLSearchParams({ view });
  if (status) qs.set('status', status);
  if (limit) qs.set('limit', String(limit));
  return fetchJson<PettyRound[]>(`/api/finance/petty/batches?${qs.toString()}`);
}

export const getRound = (id: number) => fetchJson<PettyRound>(`/api/finance/petty/batches/${id}`);

export const createRound = (body: {
  fund_id: number; claim_ids: number[]; remark?: string; attachments: Record<string, Record<string, number>>;
}) => fetchJson<PettyRound>('/api/finance/petty/batches', { method: 'POST', body: JSON.stringify(body) });

export type RoundAction = 'clear-approve' | 'clear-reject' | 'voucher' | 'pay' | 'doc-numbers';

export const postRoundAction = (id: number, action: RoundAction, body: Record<string, unknown> = {}) =>
  fetchJson<PettyRound>(`/api/finance/petty/batches/${id}/${action}`, { method: 'POST', body: JSON.stringify(body) });

/** บัญชีตั้งเบิกทั้งรอบ — เลขที่ตั้งเบิกไม่บังคับ วันที่ตั้งเบิกบังคับ (แบบ Advance) */
export const voucherRound = (id: number, body: { voucher_no: string | null; voucher_date: string }) =>
  postRoundAction(id, 'voucher', body);

/** การเงินจ่ายเงินคืนเจ้าของเงินสดทั้งรอบ → รอบกับทุกใบปิด */
export const payRound = (id: number, body: { pay_date: string; pay_doc_no: string | null }) =>
  postRoundAction(id, 'pay', body);

/** แก้เลขที่เอกสารที่กรอกผิด — ส่งเฉพาะช่องที่เปลี่ยน (เลขว่าง = ล้างเลข) */
export const editRoundDocNumbers = (id: number, body: Partial<Record<RoundDocField, string | null>>) =>
  postRoundAction(id, 'doc-numbers', body);

/** บัญชีตรวจทีละใบ: ผ่าน หรือส่งกลับแก้ไข (ต้องมีเหตุผล) */
export const reviewClaim = (formId: string, pass: boolean, remark?: string) =>
  postAction(formId, 'review', { action: pass ? 'PASS' : 'SEND_BACK', ...(remark ? { remark } : {}) });

/** บัญชีใส่/แก้หัก ณ ที่จ่ายตอนตรวจใบ (14/12/2026) · wht_amount 0 = ไม่หัก */
export const setClaimWht = (formId: string, body: { wht_amount: number; wht_base?: number | null; wht_rate?: number | null }) =>
  postAction(formId, 'wht', body);

/**
 * เลขนี้ซ้ำกับรอบอื่นไหม (แบบ duplicateDocNoWarning ของ Advance) — คืนข้อความเตือนใส่ใน confirmReview ป๊อปอัปเดียว
 * null = ไม่ซ้ำ หรือเช็กไม่ได้ (ไม่บล็อกงาน)
 */
export async function roundDuplicateWarning(field: RoundDupField, value: string | null | undefined, roundId: number): Promise<string | null> {
  const text = (value ?? '').trim();
  if (!text) return null;
  try {
    const qs = new URLSearchParams({ field, value: text, exclude_id: String(roundId) });
    const data = await fetchJson<{ batch_nos?: string[] }>(`/api/finance/petty/batches/duplicate-doc-no?${qs}`);
    const nos = data.batch_nos ?? [];
    return nos.length ? `เลขนี้ซ้ำกับรอบอื่น: ${roundDuplicateText(field, text, nos)} ตรวจให้แน่ใจก่อนยืนยัน` : null;
  } catch {
    return null;
  }
}

export type RoundFile = { key: string; fileName?: string; url: string; folder?: string };

/** ไฟล์ของรอบ (สลิปโอน) — ส่ง round_id ไปด้วยให้ route หาเจอว่าเป็นรอบไหน */
export async function listRoundFiles(round: Pick<PettyRound, 'id' | 'batch_no'>): Promise<RoundFile[]> {
  const qs = new URLSearchParams({ form_id: round.batch_no, round_id: String(round.id) });
  const res = await fetch(`/api/uploads3?${qs}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`โหลดรายการไฟล์ไม่สำเร็จ (${res.status})`);
  const data = await res.json().catch(() => ({ files: [] })) as { files?: RoundFile[] };
  return data.files ?? [];
}

/** แนบสลิปโอนเข้ารอบ ทีละไฟล์ — คืนชื่อไฟล์ที่ไม่สำเร็จ (เหมือน uploadFiles ของ Advance) */
export async function uploadRoundSlips(round: Pick<PettyRound, 'id' | 'batch_no'>, files: File[]): Promise<string[]> {
  const failed: string[] = [];
  for (const file of files) {
    const error = await uploadDirect({
      formId: round.batch_no, roundId: round.id, folder: 'pay', file, name: uniqueFileName(file.name, Date.now()),
    });
    if (error) failed.push(`${file.name} (${error})`);
  }
  return failed;
}

/** อัปโหลดไฟล์แนบของใบเงินสดย่อย โฟลเดอร์ = key ของหมวดใน spec (ดู lib/finance/petty-upload.ts) */
export async function uploadPettyFiles(formId: string, folder: string, files: File[]): Promise<string[]> {
  const failed: string[] = [];
  for (const file of files) {
    const error = await uploadDirect({ formId, folder, file, name: uniqueFileName(file.name, Date.now()) });
    if (error) failed.push(`${file.name} (${error})`);
  }
  return failed;
}

/** จำนวนไฟล์ต่อหมวด — BE ใช้ตัวเลขนี้ตรวจด่านเอกสาร (BE ไม่มี client S3 ของตัวเอง) */
export async function countAttachments(formId: string): Promise<Record<string, number>> {
  try {
    const res = await fetch(`/api/uploads3?form_id=${encodeURIComponent(formId)}`, { cache: 'no-store' });
    if (!res.ok) return {};
    const data = await res.json() as { files?: { folder?: string }[] } | { folder?: string }[];
    const rows = Array.isArray(data) ? data : (data.files ?? []);
    const out: Record<string, number> = {};
    for (const row of rows) {
      const key = row?.folder ?? 'request';
      out[key] = (out[key] ?? 0) + 1;
    }
    return out;
  } catch { return {}; }
}

export type DupResult = {
  hard: { line_no?: number; message?: string; form_id?: string | null }[];
  soft: { line_no?: number; message?: string; form_id?: string | null }[];
};

/** ตรวจซ้ำรายแถวขณะกรอก — ทำงานเมื่อมีวันที่ + รถหรือเลขอ้างอิงแล้ว (ดู dupCheckParams) */
export function checkDuplicate(params: {
  expense_type: string; event_date: string;
  truck_code?: string | null; truck_plate?: string | null; ref_no?: string | null;
  payee_name?: string | null; exclude_claim_id?: number | null;
}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') qs.set(k, String(v));
  return fetchJson<DupResult>(`/api/finance/petty/claims/duplicate-check?${qs.toString()}`);
}

/** ใบนี้จะไปหาใคร (ตาม TOA): head_required=false = เจ้าของเงินสดอนุมัติเองได้ ไม่มีขั้นหัวหน้า (ผู้ใช้สั่ง 7/11/2026) */
export type RoutePreview = {
  head_required: boolean; required_level: number | null;
  holder_employee_id: string | null; holder_name: string | null;
  over_cap: boolean; cap: number;
  /** ขั้นผู้บริหารของค่าเดินทางยอดสูง (DIV_MGR / PATH_EXEC) · ว่าง = ทางเดิม (14/12/2026) */
  exec_steps?: string[];
};

export function previewRoute(fundId: number | string, amount: number | string, expenseType?: string) {
  const qs = new URLSearchParams({ fund_id: String(fundId), amount: String(amount) });
  if (expenseType) qs.set('expense_type', expenseType);
  return fetchJson<RoutePreview>(`/api/finance/petty/claims/route-preview?${qs.toString()}`);
}

/** ยอดที่จ่ายให้เจ้านี้ในเดือน (ข้อ 13) */
export function payeeMonth(payeeName: string, month: string, excludeClaimId?: number | null) {
  const qs = new URLSearchParams({ payee_name: payeeName, month });
  if (excludeClaimId) qs.set('exclude_claim_id', String(excludeClaimId));
  return fetchJson<PayeeMonth>(`/api/finance/petty/claims/payee-month?${qs.toString()}`);
}

export type TruckOption = { truck_code: string; truck_plate: string; truck_type: string };

/** คนขับจากรายงานรถประจำวัน ATMS ณ วันใกล้วันทำรายการ — ค่าแนะนำ พจส./พจร. ฟลีท และรถที่ขับ (ผู้ใช้สั่ง 7/11/2026) */
export type DriverOption = {
  driver_code: string | null; driver_name: string | null; driver_role: string;
  fleet: string; truck_code: string | null; truck_plate: string | null; truck_type: string;
  customer_fleet?: string | null; date: string | null;
};

export function searchDrivers(q: string, date?: string | null) {
  const qs = new URLSearchParams({ q });
  if (date) qs.set('date', date);
  return fetchJson<DriverOption[]>(`/api/finance/petty/drivers?${qs.toString()}`);
}

/** ฟลีทของรถ/คนขับ ณ วันทำรายการ · ไม่พบ = null (รถไม่วิ่ง 45 วัน หรือ ATMS ไม่มี) */
export function fleetAt(params: { truck_code?: string | null; truck_plate?: string | null; driver_code?: string | null; date?: string | null }) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, String(v));
  return fetchJson<DriverOption | null>(`/api/finance/petty/fleet?${qs.toString()}`);
}

/** ค้นรถจาก master — เลือกแล้วเติมทะเบียนให้เอง ด่านซ้ำเข้มจึงเชื่อถือทะเบียนได้ */
export function searchTrucks(q: string) {
  return fetchJson<TruckOption[]>(`/api/finance/petty/trucks?q=${encodeURIComponent(q)}`);
}

export type DdLine = {
  sku: string | null; name: string | null; product_group: string | null;
  qty: number; unit: string | null; rate: number; amount: number;
  truck_code: string | null; truck_plate: string | null; driver: string | null;
  remark: string | null; sub_remark: string | null; pr: string | null; po: string | null;
};
export type DdDoc = {
  found: boolean; dd_no: string; received_date: string | null;
  warehouse: string | null; supplier: string | null; pr: string | null; po: string | null;
  lines: DdLine[]; total: number; unit: string | null; vat: number | null;
  error: string | null; total_match?: boolean; total_difference?: number;
};

/** รายละเอียด DD จาก ATMS — ส่ง claim_amount ไปด้วยเพื่อให้ BE เทียบยอดให้ */
export function getDd(ddNo: string, params: { expense_type?: string; claim_amount?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.expense_type) qs.set('expense_type', params.expense_type);
  if (params.claim_amount !== undefined) qs.set('claim_amount', String(params.claim_amount));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchJson<DdDoc>(`/api/finance/petty/dd/${encodeURIComponent(ddNo)}${suffix}`);
}

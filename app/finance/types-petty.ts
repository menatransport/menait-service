export type PettySpecField = {
  key: string; label: string; type: string; required?: boolean;
  options?: string[]; auto?: string; auto_from?: string; search?: string[];
  /** ค่าตั้งต้นของช่องในแถว/หัวใบใหม่ เช่น พจส. */
  default?: string;
  /** ช่องรถในแถว: แสดงตามลำดับใน spec (ค่าทางด่วน/ค่าเดินทาง) และแสดงแม้ไม่บังคับ — ไม่ตั้ง = รถขึ้นก่อน / ไม่บังคับถูกซ่อน */
  show?: boolean;
  /** ช่องในแถวที่มีเฉพาะบางกรณี: ซ่อน/ไม่บังคับเมื่อค่าช่อง `key` อยู่ใน `not_in` (ประเภทรถ เมื่อผู้ใช้ไม่ใช่พนักงาน 14/12/2026) */
  when?: { key: string; not_in: string[] };
  /** บังคับเฉพาะตอนเปิด/แก้ใบ ด่านอนุมัติไม่ตีใบที่เปิดก่อนเพิ่มช่องนี้ */
  new_claims_only?: boolean;
};
export type PettySpecAttachment = { key: string; label: string; required?: boolean; max?: number; note?: string };
export type PettySpec = {
  item_based?: boolean;
  item_label?: string;
  header_fields?: PettySpecField[];
  item_fields?: PettySpecField[];
  attachments?: PettySpecAttachment[];
  rules?: { when: string; require_field?: string; require_attachment?: string; at: string }[];
  duplicate_check?: {
    scope?: 'item' | 'claim';
    hard?: { keys: string[]; days: number; action: string; override?: boolean };
    soft?: { keys: string[]; days: number; action: string; override?: string };
  };
  prints?: string[];
  /** ใบพิมพ์ที่ขึ้นเฉพาะใบที่เข้าเงื่อนไข เช่น { RECEIPT_SUBSTITUTE: 'bill_kind == สำเนา' } — เงื่อนไขแบบเดียวกับ rules */
  print_when?: Record<string, string>;
  /** หน่วยนับบนใบพิมพ์ (คัน/เส้น/เที่ยว) — คนละเรื่องกับหน่วย SKU ใน atms.unit */
  print?: { unit?: string };
  atms?: { sku?: string; product_group?: string; unit?: string; vat?: number };
};
export type PettyExpenseType = {
  code: string; name_th: string; atms_sku: string | null; sort_order: number; is_active: boolean; spec: PettySpec;
};
export type PettyFund = {
  id: number; branch_code: string; division_code: string;
  holder_employee_id: string; holder_name?: string | null; fund_limit: number | null; is_active: boolean;
  /** แผนกผู้เบิกที่ใช้วงนี้ (departments.department_id) · null = ทุกแผนกของฝ่าย (ผู้ใช้สั่ง 30/12/2026) */
  claimer_department_id?: number | null;
  claimer_department_name?: string | null;
};
export type PettyClaimItem = {
  id?: number; line_no?: number; event_date: string;
  truck_code?: string | null; truck_plate?: string | null; truck_type?: string | null;
  ref_no?: string | null; qty: number; rate: number; amount: number; remark?: string | null;
  /** พจส. ต่อแถว (ค่าชั่ง/ยาง/ซ่อม) — ใช้ในใบสรุปรายการ */
  driver_name?: string | null;
  /** "พจส." / "พจร." — มี พจร. ต้องมีเลขที่ใบรับสภาพหนี้ก่อนส่งเคลียร์ (ใส่หลังโอนเงิน) */
  driver_role?: string | null;
  /** ใบยาง: รหัสตำแหน่งแบบ WMS คั่นด้วย , */
  tire_position?: string | null;
  /** ฟลีท ณ วันทำรายการจาก ATMS: Mixer L / Mixer S / Trailer / Side curtain (ผู้ใช้สั่ง 7/11/2026) */
  fleet?: string | null;
  /** รหัสคนขับจาก master (พจส. = รหัสพนักงาน · พจร. = รหัส MTMxxx) */
  driver_code?: string | null;
  /** ช่องของแถวที่ไม่มีคอลัมน์ (ขึ้นด่าน/ลงด่าน/เหตุที่ใช้/บริการ/เที่ยว) — อ่านผ่าน lib/finance/petty-item-extra (8/12/2026) */
  extra?: Record<string, string> | null;
};
export type PettyClaim = {
  id: number; form_id: string; fund_id: number; expense_type: string;
  expense_date: string; period_from: string | null; period_to: string | null;
  driver_employee_id: string | null; driver_name: string | null; payee_name: string | null;
  /** ช่องหัวใบตาม spec.header_fields ของประเภทที่ไม่ใช่รายการรถ (เส้นทาง เหตุผล ฯลฯ) */
  detail?: Record<string, unknown>;
  amount: number; dd_no: string | null; receipt_no: string | null;
  /** หักภาษี ณ ที่จ่าย — ส่งกลับไปตอน "ส่งอีกครั้ง" ไม่งั้นค่าหาย */
  /** รหัสใบสำคัญจ่าย 2100/2500/3200/3300/3500 จาก พจส./พจร.+ฟลีท (ข้อ 8) · null = ใช้ cost_center */
  expense_code?: string | null;
  wht_applicable?: boolean;
  /** ยอดหัก ณ ที่จ่าย (บาท) ผู้เบิกใส่เอง · net_amount = amount − wht_amount คือยอดที่โอนจริง (ผู้ใช้สั่ง 7/11/2026) */
  wht_amount?: number;
  net_amount?: number;
  status: import('@/lib/finance/petty-status').PettyStatus;
  created_by: string; approved_by: string | null; approved_at: string | null;
  /** เวลาเปิดใบ — ตรา e-Signature ช่องผู้ขอเบิกบนใบสำคัญจ่าย (BE เก่าไม่ส่ง = ไม่มีตรา) */
  created_at?: string | null;
  /** ศูนย์และแผนกของผู้เบิก เช่น '3B02' (lib/finance/petty-cost-centers.ts) — ใบเก่าว่าง */
  cost_center?: string | null;
  /** ชื่อ-สกุลจาก users — ใบพิมพ์/หน้าจอใช้แทนรหัส (ไม่มี = ใช้รหัส) */
  created_by_name?: string | null; approved_by_name?: string | null;
  /** หัวหน้าของผู้ขอเบิกที่อนุมัติก่อนโอน (flow v3 30/10/2026) — ใบเก่าว่าง */
  head_approved_by?: string | null; head_approved_by_name?: string | null; head_approved_at?: string | null;
  /** ขั้นผู้บริหาร ค่าเดินทางยอดสูง (14/12/2026) — ผู้บริหารสายงานคนสุดท้ายลง head_approved_by ด้วย */
  div_mgr_approved_by?: string | null; div_mgr_approved_by_name?: string | null; div_mgr_approved_at?: string | null;
  path_exec_approved_by?: string | null; path_exec_approved_by_name?: string | null; path_exec_approved_at?: string | null;
  /** คนที่เปิดดูกดอนุมัติขั้นหัวหน้าได้ไหม (BE คิดจากสายงาน) — มีเฉพาะใบที่รอหัวหน้า */
  can_head_approve?: boolean;
  /** ใบตีกลับ/บัญชีส่งกลับของคนแผนกเดียวกัน — คนดูแก้และส่งแทนได้ (BE ตอบเมื่อส่ง employee_id, 16/12/2026) */
  can_dept_fix?: boolean;
  /** ปุ่มยกเลิก: ผู้เปิดใบ/คนแผนกเดียวกัน (ตีกลับ, บัญชีส่งกลับ) หรือผู้ดูแลองค์กร (22/12/2026) */
  can_cancel?: boolean;
  /** เจ้าของเงินสดตีกลับหลังจ่ายเงิน (เช่น หัวหน้าไม่อนุมัติเคลียร์): ส่งยอดเท่าเดิม = กลับไปรอส่งเคลียร์เลย (22/12/2026) */
  returned_after_pay?: boolean;
  /** ยอดตามบิลที่จ่ายออกไปจริง (เฉพาะรายละเอียดใบ) — ต่างจาก amount ตอนแก้ยอดแล้วรออนุมัติใหม่ */
  paid_amount?: number | null;
  /** ยกเลิกหลังถึงบัญชี (เข้ากระดิ่งแจ้งบัญชี) */
  cancel_alert_at?: string | null;
  /** คำตอบของปุ่มยกเลิก: ข้อความแจ้งบัญชีทาง LINE เมื่อใบเคยถึงบัญชีแล้ว */
  alert_text?: string | null;
  /** TOA ให้เจ้าของเงินสดอนุมัติเอง ไม่มีขั้นหัวหน้า (7/11/2026) — อนุมัติแล้วชื่อหัวหน้าผู้อนุมัติ = เจ้าของเงินสด */
  head_skipped?: boolean;
  /** คิวหัวหน้า: true = รอฉันอนุมัติ (ได้อีเมล) · false = อนุมัติแทนได้ */
  is_primary?: boolean;
  transfer_date: string | null; review_remark: string | null; return_reason: string | null;
  reviewed_by: string | null; reviewed_at: string | null; submitted_to_acc_at: string | null;
  dup_override_reason: string | null; batch_id: number | null;
  /** เลขรอบเคลียร์ — มาเฉพาะ GET ใบเดียว (ใช้พิมพ์ใบสำคัญจ่าย) */
  batch_no?: string | null;
  /** เลขที่ใบรับสภาพหนี้ (มีเมื่อใบมี พจร.) — เจ้าของเงินสดใส่หลังโอนเงิน ต้องมีก่อนส่งเคลียร์ */
  debt_doc_no?: string | null;
  /** ใบนี้ต้องมีเลขรับสภาพหนี้ไหม (BE คิดให้) — BE เก่าไม่ส่ง หน้าจอคิดจาก พจร. เอง */
  needs_debt_doc?: boolean;
  items: PettyClaimItem[];
  /** ประวัติใบ — BE ยังไม่ส่ง (หน้าจอประกอบจากวันที่ในใบแทน) ถ้าส่งมาเมื่อไรใช้อันนี้ */
  logs?: PettyRoundLog[];
};
export type PettyBalance = {
  fund_id: number; holder_employee_id: string;
  advance_outstanding: number; petty_committed: number; available: number; fund_limit: number | null;
  /** เงินในกอง = Advance ค้างแต่ไม่เกินวงเงิน (BE 29/11/2026) · BE เก่าไม่ส่ง → ใช้ advance_outstanding */
  fund_money?: number;
};

/** รอบส่งเคลียร์ (flow v2 29/10/2026) — ชุดใบของกองทุนเดียว ส่งพร้อมใบปะหน้า */
export type PettyRound = {
  id: number; batch_no: string; fund_id: number;
  status: import('@/lib/finance/petty-status').PettyRoundStatus; status_label: string;
  branch_code: string | null; division_code: string | null;
  holder_employee_id: string | null; holder_name: string | null;
  total_amount: number; remark: string | null; claim_count?: number;
  submitted_by: string | null; submitted_at: string | null; clear_required_level: number | null;
  /** กองที่กำหนดผู้อนุมัติเคลียร์ไว้ (BE 26/11/2026) · ว่าง/ไม่มี = ตามสายงาน */
  clear_named?: { employee_id: string; name: string | null }[];
  clear_approved_by: string | null; clear_approved_by_name: string | null; clear_approved_at: string | null;
  clear_reject_reason: string | null;
  voucher_no: string | null; vouchered_by: string | null; vouchered_at: string | null;
  /** วันที่ตั้งเบิก YYYY-MM-DD (29/10/2026) — BE เก่ายังไม่ส่งมา */
  voucher_date?: string | null;
  pay_date: string | null; paid_by: string | null; paid_at: string | null;
  /** เลขที่ทำจ่าย (29/10/2026) — BE เก่ายังไม่ส่งมา */
  pay_doc_no?: string | null;
  closed_by: string | null; closed_at: string | null;
  /** มีเมื่อขอรายละเอียดรอบ */
  claims?: PettyClaim[];
  /** คนที่ขอดูรอบนี้กดอนุมัติเคลียร์ได้ไหม (สายงานรู้ที่ BE) */
  can_clear?: boolean;
  /** หัวหน้าที่ระบบส่งอีเมลหา (รอฉันอนุมัติ) — false = อนุมัติแทนได้ */
  is_primary?: boolean;
  /** บัญชีรับเงินของเจ้าของเงินสด — มีเฉพาะรายละเอียดรอบ และเฉพาะคนที่ต้องโอนเงิน (การเงิน แอดมิน เจ้าของเอง) */
  holder_payee?: PettyHolderPayee | null;
  /** ประวัติรอบ เก่าไปใหม่ — มีเฉพาะรายละเอียดรอบ */
  logs?: PettyRoundLog[];
};

export type PettyHolderPayee = {
  payee_account_type: string | null; bank: string | null; account_no: string | null; account_name: string | null;
};

export type PettyRoundLog = {
  action: string;
  /** ชื่อขั้นภาษาไทยจาก BE — หน้าเว็บใช้คำของ Advance ก่อน ไม่รู้จักรหัสค่อยใช้อันนี้ */
  action_label?: string | null;
  actor: string | null; actor_name: string | null; at: string | null; remark: string | null;
};

/** ความเคลื่อนไหวของใบที่เข้ารอบเคลียร์แล้ว (22/12/2026) · ทำพร้อมกันทั้งรอบ = แถวเดียว หลาย form_ids */
export type PettyActivityItem = {
  key: string; action: string; actor: string | null; actor_name: string | null; at: string | null;
  batch_no: string | null; form_ids: string[]; count: number; amount: number; remark: string | null;
};
export type PettyActivity = { items: PettyActivityItem[] };

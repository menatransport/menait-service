import type { AdvanceStatus } from '@/lib/finance/status';

export interface Requester {
  employee_id: string;
  name: string | null;
  department: string | null;
  site: string | null;
  site_code: string | null;
  position?: string | null;
}

export interface ClearItem {
  line_no: number;
  expense_date: string;
  vehicle: string | null;
  has_receipt: boolean;
  description: string;
  amount_before_vat: number;
  vat_amount: number;
  total_amount: number;
  wht_amount: number;
  net_amount: number;
}

export interface FinInfo {
  acc_code: string | null;
  acc_name: string | null;
  voucher_no: string | null;
  voucher_date: string | null;
  payment_doc_no: string | null;
  purpose: string | null;
  amount_paid: number | null;
  transfer_date: string | null;
  clear_due_date: string | null;
  paid_by: string | null;
  paid_at: string | null;
  clear_date: string | null;
  amount_actual: number | null;
  clear_doc_no: string | null;
  /** วันที่รับเอกสารตัวจริง (ติ๊กตอนปิดรายการ) */
  original_received_date?: string | null;
  clear_items?: ClearItem[];
  settle_amount: number | null;
  settle_date: string | null;
  remark: string | null;
  clear_submitted_at: string | null;
  review_remark: string | null;
  closed_by: string | null;
  closed_at: string | null;
  closed_by_name?: string | null;
  paid_by_name?: string | null;
  fin_status: string;
}

export interface AdvanceItem {
  form_id: string;
  submission_id: number;
  created_at: string | null;
  status_approve: string;
  status: AdvanceStatus;
  status_label: string;
  overdue: boolean;
  requester: Requester;
  request: RequestInfo;
  fin: FinInfo | null;
}

export interface ApprovalLog {
  level_no: number;
  action: string;
  remark: string | null;
  action_at: string | null;
  actor_name: string | null;
}

export interface FinLog {
  action: string;
  changes: Record<string, unknown> | null; // usually [before, after]; tolerate scalars
  remark: string | null;
  action_by: string | null;
  /** ชื่อคนทำ (BE ใหม่ส่งมา) — ไม่มีก็ใช้รหัสพนักงาน */
  action_by_name?: string | null;
  created_at: string | null;
}

/** ด่านอนุมัติการเคลียร์ (19/10/2026) — มีค่าเฉพาะตอนสถานะ CLEARING_APPROVAL */
export interface ClearApprovalInfo {
  step: number;
  total_steps: number;
  clause?: string | null;
  /** ข้อ TOA ตามยอดขอ — ต่างจาก clause เมื่อใช้เกินจนข้ามชั้น (19/12/2026) */
  request_clause?: string | null;
  required_level?: number | null;
  /** คนที่รออนุมัติขั้นนี้ (ไม่มีใน BE เก่า) */
  approvers?: SuggestedApprover[];
  can_approve?: boolean;
}

export interface AdvanceDetail extends AdvanceItem {
  approval?: ApprovalTierInfo | null;
  clear_approval?: ClearApprovalInfo | null;
  approval_logs: ApprovalLog[];
  fin_logs: FinLog[];
  clear_logs?: import('@/lib/finance/historyLog').ClearLog[];
}

export type AttachmentFolder = 'request' | 'pay' | 'clear' | 'related' | 'check';

export interface AttachmentFile {
  key: string;
  fileName: string;
  url: string;
  size: number;
  lastModified: string;
  folder: AttachmentFolder;
}

export interface RequestInfo {
  purpose: string | null;
  amount: number | null;
  use_date: string | null;
  cost_center?: string | null;
  bank?: string | null;
  bank_label?: string | null;
  account_no?: string | null;
  account_name?: string | null;
  payee_type?: 'SELF' | 'SUPPLIER' | null;
}

export interface ApprovalStep { step: number; required_level: number; label: string }
export interface StepApproval { step: number; employee_id: string | null; name: string | null; action_at: string | null }

export interface ApprovalTierInfo {
  clause: string;
  approver_label: string;
  required_level: number;
  /** Two-step chain (absent on an old BE = single step). */
  steps?: ApprovalStep[];
  current_step?: number | null;
  /** Current round only. */
  step_approvals?: StepApproval[];
}

export interface PendingApprovalItem {
  form_id: string;
  submission_id: number;
  created_at: string | null;
  requester: Requester;
  request: RequestInfo;
  tier: ApprovalTierInfo;
  step?: number;
  total_steps?: number;
  /** Current step's level/label (absent on an old BE -> use tier.required_level). */
  step_required_level?: number;
  step_label?: string;
  tab: 'mine' | 'delegable';
}

export interface SuggestedApprover {
  employee_id: string;
  name: string | null;
  position: string | null;
  department: string | null;
}

export interface SuggestedApprovers {
  requester_employee_id: string;
  clause: string;
  approver_label: string;
  required_level: number;
  /** Current step of a two-step chain (absent on an old BE). */
  step?: number | null;
  total_steps?: number | null;
  step_required_level?: number | null;
  step_label?: string | null;
  approvers: SuggestedApprover[];
}

/** ใบที่รอผู้ใช้คนนี้อนุมัติการเคลียร์ (BE /finance/clear-approvals/pending) */
export interface ClearPendingItem {
  form_id: string;
  amount_actual: number | null;
  amount_paid?: number | null;
  settle_amount?: number | null;
  step: number;
  total_steps: number;
  /** ระดับของขั้นที่รออยู่ และแท็บย่อยแบบคิวขอเบิก (ไม่มีใน BE เก่า → นับเป็นรอฉันอนุมัติ) */
  step_required_level?: number;
  tab?: 'mine' | 'delegable';
  clause: string | null;
  requester_employee_id: string;
  requester_name?: string | null;
  requester_department?: string | null;
  clear_submitted_at?: string | null;
}

/** แท็บเคลียร์ที่อนุมัติแล้ว: การกดล่าสุดของเราต่อใบ + สถานะใบตอนนี้ (GET /finance/clear-approvals/history) */
export interface ClearHistoryItem {
  form_id: string;
  action: 'APPROVED' | 'REJECTED';
  step: number;
  clause: string | null;
  remark: string | null;
  acted_at: string | null;
  amount_actual: number | string | null;
  amount_paid: number | string | null;
  settle_amount: number | string | null;
  status: string | null;
  overdue?: boolean;
  requester_employee_id: string;
  requester_name?: string | null;
  requester_department?: string | null;
}

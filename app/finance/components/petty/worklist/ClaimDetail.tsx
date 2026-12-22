'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { MascotLoader } from '@/components/loading';
import { useSessionContext } from '@/app/context/SessionContext';
import type { PettyClaim, PettyExpenseType, PettyFund } from '@/app/finance/types-petty';
import { expenseCodeLabel } from '@/lib/finance/petty-expense-code';
import { claimCostCenterLine } from '@/lib/finance/petty-cost-centers';
import { canApprove, canReview } from '@/lib/finance/petty-access';
import { needsDebtDoc } from '@/lib/finance/petty-debt';
import { fundLabelWithHolder } from '@/lib/finance/petty-fund-label';
import { formatThaiId, payeeAccountCopyText, payeeBankText, PAYEE_ID_CARD_KEY } from '@/lib/finance/petty-payee';
import { CopyTextButton } from '../../CopyTextButton';
import { isItemBased } from '@/lib/finance/petty-spec';
import { claimItemRows } from '@/lib/finance/petty-item-extra';
import { transferCalc } from '@/lib/finance/petty-transfer';
import { canAddTransferSlip, canUploadPettyFile } from '@/lib/finance/petty-upload';
import { PETTY_EXEC_STATUSES, isPreHolder } from '@/lib/finance/petty-status';
import { claimHistory } from '@/lib/finance/petty-worklist';
import { canEditReturned, paidBlocksCancel, wasPaid } from '@/lib/finance/petty-edit';
import { formatBaht, formatDate } from '@/lib/finance/status';
import { showAlert, showSuccess } from '../../../api';
import { checkDuplicate, getClaim, getExpenseTypes, getFunds, resubmitClaim, type PettyAction } from '../../../petty-api';
import { Field, NoAccess, Panel } from '../../FinanceShell';
import { CancelAlertDialog } from '../CancelAlert';
import { DdSheet } from '../DdSheet';
import { DocumentPreset } from '../DocumentPreset';
import { FlowSteps } from '../FlowSteps';
import { GatePanel, type GateDup, type GateItem } from '../GatePanel';
import { HeaderItemTable } from '../HeaderItemTable';
import { ItemGrid } from '../ItemGrid';
import { PettyAttachments } from '../PettyAttachments';
import { PettyPrintButton } from '../PettyPrintButton';
import { PettyShareLink } from '../PettyShareLink';
import { actionDoneText, runPettyAction } from '../petty-actions';
import { debtDocButton, docsState } from '../approvals/model';
import { ClaimReviewPanel } from './ClaimReviewPanel';
import { HistoryPanel } from './HistoryPanel';
import { PRIMARY_BTN } from './RoundVoucherForm';
import { ClaimBadge } from './StatusBadges';
import { pettyConfirm } from '../petty-confirm';

/** ประเภทกรอกหัวใบที่โชว์ตารางรายการค่าใช้จ่ายแบบดูอย่างเดียว (ผู้ใช้สั่ง 7/12/2026) */
const HEADER_ITEM_TYPES = new Set(['TOLL', 'TRAVEL']);

type FileRow = { key: string; fileName?: string; url: string; folder?: string };
type Gate = { missing: GateItem[]; holderMissing: GateItem[]; hard: GateDup[]; soft: GateDup[] };

const OUTLINE_BTN = 'h-11 rounded-xl';

/**
 * ใบเงินสดย่อยหนึ่งใบ ใช้ทั้งในแผงด้านข้าง (PettySheet) และหน้าเต็ม — เรียงแบบ FinanceAdvanceDetail:
 * ข้อมูลใบ · รายการ · DD · ไฟล์แนบทุกขั้นตอน · กล่องทำงานตามบทบาท · ประวัติ
 * กล่องทำงาน: เจ้าของเงินสด (อนุมัติจ่าย/ตีกลับ/เลข DD/เลขรับสภาพหนี้) · ผู้เปิดใบ (ส่งอีกครั้ง) · บัญชี (ตรวจผ่าน/ส่งกลับแก้ไข)
 * · สิทธิ์จริงตัดสินที่ BE
 */
/** ช่อง "หัวหน้าผู้อนุมัติ": ใบที่ TOA ให้เจ้าของเงินสดอนุมัติเอง ไม่มีขั้นหัวหน้า (7/11/2026) */
export function headApproverText(claim: PettyClaim): string {
  if (claim.head_skipped) {
    const who = claim.approved_by_name ?? claim.approved_by;
    return who ? `${who} (เจ้าของเงินสด อนุมัติเองตาม TOA)` : 'ไม่ต้องผ่านหัวหน้า (ยอดอยู่ในอำนาจเจ้าของเงินสดตาม TOA)';
  }
  return claim.head_approved_by_name ?? claim.head_approved_by ?? (claim.status === 'PENDING_HEAD' ? 'รออนุมัติ' : '-');
}

/** ใบที่เข้าขั้นผู้บริหาร (ค่าเดินทางยอดสูง 14/12/2026) — แสดงผู้จัดการฝ่าย/ผู้บริหารสายงานแทนช่องหัวหน้า */
export function isExecClaim(claim: PettyClaim): boolean {
  return (PETTY_EXEC_STATUSES as string[]).includes(claim.status) || !!claim.div_mgr_approved_by || !!claim.path_exec_approved_by;
}

export function execApproverText(claim: PettyClaim, step: 'div_mgr' | 'path_exec'): string {
  const who = step === 'div_mgr' ? (claim.div_mgr_approved_by_name ?? claim.div_mgr_approved_by)
    : (claim.path_exec_approved_by_name ?? claim.path_exec_approved_by);
  if (who) return who;
  const waiting = step === 'div_mgr' ? 'PENDING_DIV_MGR' : 'PENDING_PATH_EXEC';
  if (claim.status === waiting) return 'รออนุมัติ';
  if (step === 'div_mgr' && claim.status === 'PENDING_PATH_EXEC') return 'ข้าม (ฝ่ายนี้ไม่มีผู้จัดการ)';
  return '-';
}

export function ClaimDetail({ formId, onChanged, onOpenRound }: {
  formId: string;
  onChanged?: () => void;
  /** มี = เปิดรอบในหน้าเดิม (แผงด้านข้าง) · ไม่มี = ลิงก์ไปหน้ารอบ */
  onOpenRound?: (batchId: number) => void;
}) {
  const { user } = useSessionContext();
  const [claim, setClaim] = useState<PettyClaim | null>(null);
  const [type, setType] = useState<PettyExpenseType | null>(null);
  const [fund, setFund] = useState<PettyFund | null>(null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [gate, setGate] = useState<Gate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    try {
      const res = await fetch(`/api/uploads3?form_id=${encodeURIComponent(formId)}`, { cache: 'no-store' });
      if (res.ok) setFiles(((await res.json()) as { files?: FileRow[] }).files ?? []);
    } catch { /* รายการไฟล์โหลดไม่ได้ ไม่ทำให้หน้าล้ม */ }
  }, [formId]);

  const load = useCallback(async () => {
    try {
      const [c, types, funds] = await Promise.all([getClaim(formId), getExpenseTypes(), getFunds(true)]);
      setClaim(c);
      setType(types.find(t => t.code === c.expense_type) ?? null);
      setFund(funds.find(f => f.id === c.fund_id) ?? null);
      await loadFiles();
    } catch (err) {
      setError((err as Error).message);
    }
  }, [formId, loadFiles]);

  useEffect(() => { setClaim(null); setError(null); setGate(null); void load(); }, [load]);

  const spec = type?.spec ?? {};
  const isHolder = canApprove(user, fund);
  // เจ้าของเงินสดกดจ่ายได้หลังหัวหน้าอนุมัติแล้วเท่านั้น (คนอนุมัติกับคนโอนเป็นคนละคน)
  const holderCanPay = isHolder && claim?.status === 'PENDING_APPROVAL';

  // ด่านล่วงหน้าเฉพาะใบที่รออนุมัติ: เอกสารที่ขาดตาม spec (แยกของคนเปิดใบ/สลิปโอนของเจ้าของเงินสด แบบการ์ดหน้าอนุมัติ)
  // + ซ้ำรายแถวจาก BE (ด่านจริงคือตอนกด)
  useEffect(() => {
    if (!claim || !type || !holderCanPay) { setGate(null); return; }
    let alive = true;
    (async () => {
      const counts: Record<string, number> = {};
      for (const f of files) counts[f.folder ?? 'request'] = (counts[f.folder ?? 'request'] ?? 0) + 1;
      const docs = docsState(type.spec, counts, claim);
      const missing: GateItem[] = docs.fromClerk.map(label => ({ label }));
      const holderMissing: GateItem[] = docs.fromHolder.map(label => ({ label }));
      const hard: GateDup[] = []; const soft: GateDup[] = [];
      for (const [i, row] of claim.items.entries()) {
        if (!row.event_date) continue;
        try {
          const res = await checkDuplicate({ expense_type: claim.expense_type, event_date: row.event_date,
            truck_code: row.truck_code, truck_plate: row.truck_plate, ref_no: row.ref_no, payee_name: claim.payee_name,
            exclude_claim_id: claim.id });
          res.hard.forEach(d => hard.push({ ...d, line_no: i + 1 }));
          res.soft.forEach(d => soft.push({ ...d, line_no: i + 1 }));
        } catch { /* บอกล่วงหน้าไม่ได้ก็ไม่เป็นไร */ }
      }
      if (alive) setGate({ missing, holderMissing, hard, soft });
    })();
    return () => { alive = false; };
  }, [claim, type, files, holderCanPay]);

  const changed = async () => { await load(); onChanged?.(); };

  // ใบที่ถูกตีกลับ: ผู้เปิดใบแนบเอกสารที่ขาดแล้วส่งกลับเข้าคิวเดิม (ตีกลับผู้เบิก → เจ้าของเงินสด · บัญชีส่งกลับ → บัญชีโดยตรง)
  // เจ้าของเงินสดตีกลับหลังจ่าย (22/12/2026): ส่งยอดเดิม = กลับไปรอส่งเคลียร์ ไม่ต้องอนุมัติใหม่
  const toHolder = claim?.returned_after_pay === true;
  async function resubmit() {
    if (!claim) return;
    const toAccounting = claim.status === 'SENT_BACK';
    // ตีกลับผู้เบิก → เริ่มอนุมัติใหม่: TOA ให้เจ้าของเงินสดอนุมัติเองได้ → ไปเจ้าของเงินสดเลย ไม่งั้นรอหัวหน้า (ระบบตัดสินตอนส่ง)
    const res = await pettyConfirm({ title: toAccounting ? 'ส่งกลับให้บัญชีตรวจอีกครั้ง?' : toHolder ? 'ส่งกลับให้เจ้าของเงินสด?' : 'ส่งขออนุมัติอีกครั้ง?',
      text: toAccounting ? `ใบ ${claim.form_id} · แนบเอกสารที่ขาดครบแล้วใช่ไหม`
        : toHolder ? `ใบ ${claim.form_id} · ยอดเท่าเดิม ไม่ต้องอนุมัติใหม่ ใบจะไปรอเจ้าของเงินสดส่งเคลียร์`
        : `ใบ ${claim.form_id} · แก้ครบแล้วใช่ไหม ใบจะไปหาเจ้าของเงินสด หรือหัวหน้าก่อนถ้ายอดเกินอำนาจเจ้าของเงินสด`,
      confirmButtonText: 'ส่ง' }) as { isConfirmed?: boolean };
    if (!res?.isConfirmed) return;
    setBusy('resubmit');
    try {
      await resubmitClaim(claim);
      await changed();
    } catch (err) {
      showAlert({ icon: 'error', title: 'ส่งไม่สำเร็จ', text: (err as Error).message });
    } finally { setBusy(null); }
  }

  // ยกเลิกใบที่ถึงบัญชีแล้ว → BE ส่งข้อความแจ้งบัญชีกลับมา (22/12/2026)
  const [alertText, setAlertText] = useState<string | null>(null);
  async function act(action: PettyAction) {
    if (!claim) return;
    setBusy(action);
    try {
      if (await runPettyAction(claim, action, { spec, onDone: out => setAlertText(out?.alert_text ?? null) })) {
        showSuccess(actionDoneText(action), `ใบ ${claim.form_id}`);
        await changed();
      }
    } finally { setBusy(null); }
  }

  if (error) return <NoAccess text={error} />;
  if (!claim) return <Panel title="รายละเอียดใบเบิก"><div className="py-8"><MascotLoader text="กำลังโหลดรายละเอียด" size={80} /></div></Panel>;

  const typeName = type?.name_th ?? claim.expense_type;
  const canUpload = canUploadPettyFile({ user: user ?? { employee_id: null }, claim, fund });
  const canAddTransfer = !!user?.employee_id && canAddTransferSlip('transfer', claim, true); // เปิดดูใบอยู่ = เห็นใบ
  const counts = files.reduce<Record<string, number>>((acc, f) => { const k = f.folder ?? 'request'; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
  // สลิปโอน (holderMissing) ไม่กั้นปุ่มแล้ว — แนบในกล่องอนุมัติจ่ายพร้อมยืนยัน (ผู้ใช้สั่ง 5/11/2026)
  const blocked = (gate?.missing.length ?? 0) > 0 || (gate?.hard.length ?? 0) > 0;
  const usesDd = (spec.prints ?? []).includes('DD');
  const debtLabel = debtDocButton(claim);
  const isClerk = !!user?.employee_id && user.employee_id === claim.created_by;
  const calc = transferCalc(claim.amount, typeof claim.detail?.payee_type === 'string' ? claim.detail.payee_type : null, claim.wht_amount);
  const payeeBank = payeeBankText(claim.detail);
  const payeeAccountNo = payeeAccountCopyText(claim.detail);
  const roundLink = claim.batch_id === null ? null : onOpenRound ? (
    <button type="button" onClick={() => onOpenRound(claim.batch_id!)} className="text-brand-600 hover:underline">ดูรอบส่งเคลียร์</button>
  ) : (
    <Link href={`/finance/petty/rounds/${claim.batch_id}`} className="text-brand-600 hover:underline">ดูรอบส่งเคลียร์</Link>
  );

  return (
    <>
      <div className="flex justify-end"><PettyPrintButton claim={claim} fund={fund} spec={spec} typeName={typeName} /></div>

      <Panel title={`ใบเบิก ${claim.form_id}`} actions={<ClaimBadge status={claim.status} />}>
        <div className="mb-4 rounded-xl border border-gray-100 bg-gray-50 px-3 py-2"><FlowSteps status={claim.status} /></div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="ประเภท" value={typeName} />
          <Field label="จ่ายให้" value={(
            <span>
              {payeeBank ? `${claim.payee_name ?? '-'} · ${payeeBank}` : (claim.payee_name ?? '-')}
              {payeeAccountNo && <span className="ml-1.5 inline-block align-middle"><CopyTextButton text={payeeAccountNo} label="คัดลอกเลขบัญชี" /></span>}
            </span>
          )} />
          {!!claim.detail?.[PAYEE_ID_CARD_KEY] && (
            <Field label="เลขบัตรประชาชนผู้รับเงิน" value={formatThaiId(String(claim.detail[PAYEE_ID_CARD_KEY]))} />
          )}
          <Field label="ยอดเงิน" value={`${formatBaht(claim.amount)} บาท`} />
          <Field label="ยอดที่ต้องโอนจริง" value={(
            <span title={calc.note}>{formatBaht(calc.transfer)} บาท{calc.kind !== 'none' && (
              <span className="ml-1 text-xs font-normal text-ink-500">({calc.kind === 'withhold' ? `หัก ณ ที่จ่าย ${formatBaht(calc.tax)}` : `บริษัทออกภาษีให้ ${formatBaht(calc.tax)}`})</span>
            )}</span>
          )} />
          <Field label="ช่วงวันที่ค่าใช้จ่าย" value={claim.period_from && claim.period_to ? `${formatDate(claim.period_from)} – ${formatDate(claim.period_to)}` : formatDate(claim.expense_date)} />
          <Field label="เลขที่ใบรับสินค้า (DD)" value={claim.dd_no ?? (usesDd ? 'ยังไม่กรอก' : '-')} />
          <Field label="เจ้าหน้าที่ผู้เปิดใบ" value={claim.created_by_name ?? claim.created_by} />
          <Field label="วงเงินสดย่อย" value={fund ? fundLabelWithHolder(fund) : '-'} />
          <Field label="รหัสค่าใช้จ่ายของผู้เบิก (บัญชี)" value={claimCostCenterLine(claim, fund) || '-'} />
          <Field label="รหัสใบสำคัญจ่าย" value={claim.expense_code ? expenseCodeLabel(claim.expense_code) : 'ตามแผนกผู้เบิก'} />
          {isExecClaim(claim) ? (
            <>
              <Field label="ผู้จัดการฝ่ายอนุมัติ" value={execApproverText(claim, 'div_mgr')} />
              <Field label="ผู้บริหารสายงานอนุมัติ" value={execApproverText(claim, 'path_exec')} />
            </>
          ) : <Field label="หัวหน้าผู้อนุมัติ" value={headApproverText(claim)} />}
          <Field label="เจ้าของเงินสด (ผู้อนุมัติจ่าย)" value={claim.approved_by_name ?? claim.approved_by ?? '-'} />
          <Field label="วันที่จ่าย" value={claim.transfer_date ? formatDate(claim.transfer_date) : '-'} />
          {(claim.debt_doc_no || needsDebtDoc(claim)) && (
            <Field label="เลขที่ใบรับสภาพหนี้ (มี พจร.)" value={claim.debt_doc_no ?? 'ยังไม่ได้ใส่'} />
          )}
          {roundLink && <Field label="รอบส่งเคลียร์" value={roundLink} />}
        </div>
      </Panel>

      {isItemBased(spec) && (
        <Panel title={`${spec.item_label ?? 'รายการ'} (${claim.items.length})`}>
          {/* แถวแบน: ขึ้นด่าน/ลงด่าน ฯลฯ จาก item.extra · ใบค่าทางด่วน/ค่าเดินทางเก่ายืมจากหัวใบ (8/12/2026) */}
          <ItemGrid spec={spec} rows={claimItemRows(claim) as never[]} onChange={() => {}} readOnly />
        </Panel>
      )}
      {/* spec ยังกรอกหัวใบอยู่ (ก่อนรัน migration 2026-12-08c หรือถอยกลับ) */}
      {!isItemBased(spec) && HEADER_ITEM_TYPES.has(claim.expense_type) && (
        <Panel title={`รายการค่าใช้จ่าย (${claim.items.length || 1})`}>
          <HeaderItemTable claim={claim} />
        </Panel>
      )}

      {usesDd && (
        <Panel title="ใบรับสินค้า (DD) จาก ATMS">
          <DdSheet ddNo={claim.dd_no} expenseType={claim.expense_type} claimAmount={claim.amount} />
        </Panel>
      )}

      <Panel title="ไฟล์แนบทุกขั้นตอน">
        <div className="mb-3"><DocumentPreset spec={spec} typeName={typeName} counts={counts} /></div>
        <PettyAttachments formId={claim.form_id} spec={spec}
          files={files.map(f => ({ key: f.key, fileName: f.fileName, url: f.url, folder: f.folder ?? 'other' }))}
          canUpload={canUpload} canAddTransfer={canAddTransfer} onChanged={() => void loadFiles()} />
        {!canUpload && (
          <p className="mt-2 text-xs text-ink-400">
            {canAddTransfer ? 'แนบหลักฐานโอนเงินเพิ่มได้ · หมวดอื่นแนบได้เฉพาะเจ้าหน้าที่ผู้เปิดใบและเจ้าของเงินสด จนกว่าบัญชีจะตรวจผ่าน'
              : 'แนบไฟล์เพิ่มได้เฉพาะเจ้าหน้าที่ผู้เปิดใบและเจ้าของเงินสด จนกว่าบัญชีจะตรวจผ่าน'}
          </p>
        )}
      </Panel>

      {claim.status === 'RETURNED' && claim.return_reason && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">ตีกลับผู้เบิก รอแก้แล้วส่งใหม่: {claim.return_reason}</p>
      )}
      {claim.status === 'SENT_BACK' && (
        <p className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
          ส่งกลับแก้ไข — รอผู้เปิดใบแก้แล้วส่งกลับมาที่บัญชี: {claim.review_remark || '-'}
        </p>
      )}
      {/* บัญชีส่งกลับแล้วแก้ยอด (21/12/2026): เงินออกไปแล้ว อนุมัติใหม่แล้วใบกลับเข้ารอบเดิม */}
      {wasPaid(claim) && (isPreHolder(claim.status) || claim.status === 'PENDING_APPROVAL' || claim.status === 'RETURNED') && (
        <p className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
          {claim.batch_id != null
            ? 'ใบนี้จ่ายเงินไปแล้ว แก้ยอดหลังบัญชีส่งกลับ (ยอดเดิมดูในประวัติ) — อนุมัติยอดใหม่แล้วใบกลับเข้ารอบเดิมที่บัญชี · ส่วนต่างโอนเพิ่มหรือเรียกคืนตามจริง ยกเลิกใบไม่ได้'
            : toHolder
              ? 'ใบนี้จ่ายเงินไปแล้ว ยอดยังกันไว้ในวงเงิน — ยอดเท่าเดิมส่งแล้วไปรอส่งเคลียร์เลย ยอดเปลี่ยนต้องอนุมัติใหม่ · ยกเลิกใบได้ แต่ต้องคืนเงินให้เจ้าของเงินสดเอง'
              : 'ใบนี้จ่ายเงินไปแล้วและแก้ยอด (ยอดเดิมดูในประวัติ) — อนุมัติยอดใหม่แล้วใบกลับไปรอส่งเคลียร์ · ส่วนต่างโอนเพิ่มหรือเรียกคืนตามจริง'}
        </p>
      )}
      {claim.dup_override_reason && (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-ink-700">เจ้าของเงินสดยืนยันทับเรื่องรายการซ้ำ: {claim.dup_override_reason}</p>
      )}

      {/* ผู้เปิดใบ: ส่งลิงก์ขออนุมัติทาง LINE (แบบ Advance) ระหว่างรอหัวหน้า/เจ้าของเงินสด */}
      {isClerk && (isPreHolder(claim.status) || claim.status === 'PENDING_APPROVAL') && (
        <PettyShareLink claim={claim} typeName={typeName} />
      )}

      {/* หัวหน้าของผู้ขอเบิก: อนุมัติก่อนเจ้าของเงินสดโอน (flow v3) — เจ้าของเงินสดที่เป็นหัวหน้าด้วยใช้แผงอนุมัติจ่ายข้างล่าง */}
      {isPreHolder(claim.status) && claim.can_head_approve && (!isHolder || user?.is_petty_super) && (
        <Panel title={claim.status === 'PENDING_DIV_MGR' ? 'ผู้จัดการฝ่ายอนุมัติ'
          : claim.status === 'PENDING_PATH_EXEC' ? 'ผู้บริหารสายงานอนุมัติ' : 'หัวหน้าอนุมัติ'}>
          <div className="space-y-3">
            <p className="text-sm text-ink-700">
              {claim.status === 'PENDING_DIV_MGR'
                ? 'อนุมัติแล้วใบไปที่ผู้บริหารสายงาน (ถ้าฝ่ายนี้มี) แล้วถึงเจ้าของเงินสด'
                : 'อนุมัติแล้วใบไปที่เจ้าของเงินสด เพื่ออนุมัติจ่ายและโอนเงิน'}
            </p>
            <Button type="button" onClick={() => void act('head-approve')} disabled={busy !== null} className={PRIMARY_BTN}>
              {busy === 'head-approve' ? 'กำลังบันทึก...' : 'อนุมัติ'}
            </Button>
            <Button type="button" variant="outline" onClick={() => void act('return')} disabled={busy !== null}
              className={`${OUTLINE_BTN} w-full border-rose-300 text-rose-600 hover:bg-rose-50`}>
              ตีกลับผู้เบิก
            </Button>
          </div>
        </Panel>
      )}
      {claim.status === 'PENDING_HEAD' && isHolder && !user?.is_petty_super && (
        <p className="rounded-2xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          ใบนี้ยอดเกินอำนาจอนุมัติของคุณตาม TOA ต้องรอหัวหน้าของผู้ขอเบิกอนุมัติก่อน แล้วคุณถึงอนุมัติจ่ายได้
        </p>
      )}
      {(PETTY_EXEC_STATUSES as string[]).includes(claim.status) && isHolder && !user?.is_petty_super && (
        <p className="rounded-2xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          ใบนี้ยอดถึงเกณฑ์ผู้บริหาร ต้องรอผู้จัดการฝ่ายและผู้บริหารสายงานของผู้ขอเบิกอนุมัติก่อน แล้วคุณถึงอนุมัติจ่ายได้
        </p>
      )}

      {/* เจ้าของเงินสด: อนุมัติจ่าย */}
      {holderCanPay && (
        <>
          {gate && <GatePanel {...gate} />}
          <Panel title="อนุมัติจ่าย">
            <div className="space-y-3">
              <Button type="button" onClick={() => void act('approve')} disabled={busy !== null || blocked} className={PRIMARY_BTN}>
                {busy === 'approve' ? 'กำลังบันทึก...' : 'อนุมัติจ่าย'}
              </Button>
              {blocked && <p className="text-xs text-rose-700">อนุมัติไม่ได้จนกว่าเอกสารจะครบ และไม่มีรายการซ้ำ ดูกล่องด้านบน</p>}
              <Button type="button" variant="outline" onClick={() => void act('return')} disabled={busy !== null}
                className={`${OUTLINE_BTN} w-full border-rose-300 text-rose-600 hover:bg-rose-50`}>
                ตีกลับผู้เบิก
              </Button>
            </div>
          </Panel>
        </>
      )}

      {/* เจ้าของเงินสด: ใบที่อนุมัติจ่ายแล้ว รอรวมรอบ · ใส่เลข DD / เลขรับสภาพหนี้ (ใบมี พจร.) ให้ครบก่อนส่งเคลียร์ */}
      {isHolder && claim.status === 'APPROVED' && (
        <Panel title="ส่งเคลียร์">
          {debtLabel && !claim.debt_doc_no?.trim() && (
            <p className="mb-3 text-xs text-amber-700">ใบนี้มี พจร. ใส่เลขรับสภาพหนี้ก่อน ถึงจะส่งเคลียร์ได้</p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            {usesDd && (
              <Button type="button" variant={claim.dd_no ? 'outline' : 'default'} onClick={() => void act('dd')} disabled={busy !== null}
                className={`${OUTLINE_BTN} flex-1 ${claim.dd_no ? '' : 'bg-brand-600 text-white hover:bg-brand-700'}`}>
                {claim.dd_no ? 'แก้เลข DD' : 'ใส่เลข DD'}
              </Button>
            )}
            {debtLabel && (
              <Button type="button" variant={claim.debt_doc_no ? 'outline' : 'default'} onClick={() => void act('debt-doc')} disabled={busy !== null}
                className={`${OUTLINE_BTN} flex-1 ${claim.debt_doc_no ? '' : 'bg-brand-600 text-white hover:bg-brand-700'}`}>
                {busy === 'debt-doc' ? 'กำลังบันทึก...' : debtLabel}
              </Button>
            )}
            <Link href="/finance/petty/approvals?tab=clear"
              className={`${OUTLINE_BTN} inline-flex flex-1 items-center justify-center border border-gray-200 px-4 text-sm font-medium text-ink-700 hover:bg-gray-50`}>
              ไปส่งเคลียร์เป็นรอบ
            </Link>
          </div>
        </Panel>
      )}

      {/* ผู้เปิดใบ หรือคนแผนกเดียวกัน (ผู้ใช้สั่ง 16/12/2026): แก้แล้วส่งอีกครั้ง */}
      {(isClerk || claim.can_dept_fix === true) && (claim.status === 'RETURNED' || claim.status === 'SENT_BACK') && (
        <Panel title="ส่งอีกครั้ง">
          {/* ใบที่ถูกตีกลับ แก้รายการ/ยอดได้ (ผู้ใช้สั่ง 17/11/2026) · ใบที่บัญชีส่งกลับก็แก้ได้ (21/12/2026): ยอดเท่าเดิมตรงกลับบัญชี ยอดเปลี่ยนอนุมัติใหม่ */}
          <div className="flex flex-col gap-2 sm:flex-row">
            {canEditReturned(claim, user?.employee_id) && (
              <Link href={`/finance/petty/new?edit=${encodeURIComponent(claim.form_id)}`}
                className={`${OUTLINE_BTN} inline-flex flex-1 items-center justify-center border border-gray-200 px-4 text-sm font-medium text-ink-700 hover:bg-gray-50`}>
                แก้ไขใบ
              </Link>
            )}
            {/* บัญชีส่งกลับ: ผู้เปิดใบหรือคนแผนกเดียวกันแก้เลข DD ได้ (ผู้ใช้สั่ง 16/12/2026) · BE ตรวจซ้ำ */}
            {claim.status === 'SENT_BACK' && usesDd && (
              <Button type="button" variant="outline" onClick={() => void act('dd')} disabled={busy !== null}
                className={`${OUTLINE_BTN} flex-1`}>
                {busy === 'dd' ? 'กำลังบันทึก...' : claim.dd_no ? 'แก้เลข DD' : 'ใส่เลข DD'}
              </Button>
            )}
            <Button type="button" onClick={() => void resubmit()} disabled={busy !== null} className={`${PRIMARY_BTN} flex-1`}>
              {busy === 'resubmit' ? 'กำลังส่ง...' : claim.status === 'SENT_BACK' ? 'ส่งกลับให้บัญชี' : toHolder ? 'ส่งกลับให้เจ้าของเงินสด' : 'ส่งอีกครั้งโดยไม่แก้รายการ'}
            </Button>
          </div>
          {claim.status === 'SENT_BACK' && canEditReturned(claim, user?.employee_id) && (
            <p className="mt-2 text-xs text-ink-500">ต้องแก้รายการหรือยอด กด “แก้ไขใบ” — ยอดเท่าเดิมส่งตรงกลับบัญชี ยอดเปลี่ยนต้องให้เจ้าของเงินสดอนุมัติใหม่ก่อน · แค่แนบเอกสาร/แก้ DD กด “ส่งกลับให้บัญชี”</p>
          )}
          {(claim.status === 'RETURNED' || claim.status === 'SENT_BACK') && (isClerk || claim.can_cancel === true) && (
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {claim.status === 'RETURNED' ? <p className="text-xs text-ink-500">ต้องแก้ยอดหรือรายการ กด “แก้ไขใบ” · แค่แนบไฟล์เพิ่ม แนบด้านบนแล้วกด{toHolder ? '“ส่งกลับให้เจ้าของเงินสด”' : 'ส่งอีกครั้ง'}</p> : <span />}
              {/* ไม่เบิกแล้ว: ยกเลิกได้เฉพาะตอนใบอยู่กับผู้เปิด (ผู้ใช้สั่ง 4/12/2026) · จ่ายเงินไปแล้วยกเลิกไม่ได้ (21/12/2026)
                  · บัญชีตรวจไม่ผ่าน (SENT_BACK) ยกเลิกได้ ถือว่ายังไม่ได้ทำจ่าย · คนแผนกเดียวกันยกเลิกได้ (22/12/2026) — BE ส่ง can_cancel */}
              {(claim.can_cancel ?? !paidBlocksCancel(claim)) && <button type="button" onClick={() => void act('cancel')} disabled={busy !== null}
                className="shrink-0 text-sm font-medium text-rose-700 hover:underline disabled:opacity-50">
                {busy === 'cancel' ? 'กำลังยกเลิก...' : 'ไม่เบิกแล้ว ยกเลิกใบนี้'}
              </button>}
            </div>
          )}
        </Panel>
      )}

      {/* บัญชี: ตรวจทีละใบ */}
      {canReview(user) && claim.status === 'AWAITING_REVIEW' && (
        <ClaimReviewPanel key={claim.status} claim={claim} needsDd={usesDd} onSaved={() => void changed()} />
      )}

      <HistoryPanel entries={claimHistory(claim)} />
      {alertText && <CancelAlertDialog text={alertText} onClose={() => setAlertText(null)} />}
    </>
  );
}

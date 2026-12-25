'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { fetchJson, putAction, sendOverdueReminders, showAlert, showConfirm, showSuccess } from '../api';
import type { AdvanceDetail } from '../types';
import { AdvanceSummary } from './AdvanceSummary';
import { PrintDocumentButton } from './PrintDocumentButton';
import { AttachmentPanel } from './AttachmentPanel';
import { NoAccess, Panel } from './FinanceShell';
import { ShareApprovalLink, ShareClearApprovalLink } from './ShareApprovalLink';
import { MascotLoader } from '@/components/loading';
import { ClearApprovalPanel } from './ClearApprovalPanel';
import { useClearApprovals } from '../useClearApprovals';
import { LogList } from './LogList';
import { PayForm } from './PayForm';
import { ReviewPanel } from './ReviewPanel';
import { ExtraProofPanel } from './ExtraProofPanel';
import { canAttachExtraProof, pendingProofBanner } from '@/lib/finance/extraProof';
import { VoucherForm } from './VoucherForm';
import { latestReturnRemark } from '@/lib/finance/returnInfo';
import { PERM, can, canCancelAdvance, canEditDocNumbers, canEditUseDate, canSendVoucherBack } from '@/lib/finance/permissions';
import { EditDocNumbersButton } from './EditDocNumbersButton';
import { EditUseDateButton } from './EditUseDateButton';
import { useFinancePermissions } from '../usePermissions';
import { canDeleteAdvFile, isAdvRequester } from '@/lib/finance/adv-access';
import { useSessionContext } from '@/app/context/SessionContext';

export function FinanceAdvanceDetail({ formId, onChanged }: { formId: string; onChanged?: () => void }) {
  const [detail, setDetail] = useState<AdvanceDetail | null>(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const { user } = useSessionContext();

  const load = useCallback(() => {
    fetchJson<AdvanceDetail>(`/api/finance/advances/${encodeURIComponent(formId)}`)
      .then(d => { setDetail(d); setError(''); })
      .catch(err => setError(err.message));
  }, [formId]);

  useEffect(() => { load(); }, [load]);

  const onSaved = (d: AdvanceDetail) => { setDetail(d); setRefreshKey(k => k + 1); onChanged?.(); };

  const perms = useFinancePermissions();
  const clearQueue = useClearApprovals(refreshKey);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const returnToRequester = async () => {
    if (inFlight.current) return;
    const res = await showConfirm({
      title: 'ตีกลับให้ผู้เบิกแก้ไข?', text: detail?.form_id,
      input: 'textarea', inputPlaceholder: 'เหตุผลที่ตีกลับ', inputAttributes: { maxlength: '1000' },
      inputValidator: (v: string) => (v?.trim() ? undefined : 'กรุณาระบุเหตุผลที่ตีกลับ'),
    });
    if (!res.isConfirmed) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const saved = await putAction(formId, 'return', { remark: String(res.value).trim() });
      await showSuccess('ตีกลับให้ผู้เบิกแก้ไขแล้ว');
      onSaved(saved);
    } catch (err) {
      showAlert({ icon: 'error', title: 'ตีกลับไม่สำเร็จ', text: (err as Error).message });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // ตีกลับแบบยกเลิก (ผู้ใช้สั่ง 04/11/2026): จบใบเลย ผู้เบิกแก้/ส่งใหม่ไม่ได้ ใช้กับใบที่ไม่ต้องเบิกแล้วหรือใบตีกลับที่ผู้เบิกไม่ส่งกลับ
  const cancelRequest = async () => {
    if (inFlight.current) return;
    const res = await showConfirm({
      title: 'ตีกลับแบบยกเลิก?', text: `${detail?.form_id ?? ''} · ยกเลิกแล้วใบนี้จะปิดเลย ผู้เบิกแก้ไขหรือส่งใหม่ไม่ได้ ถ้ายังต้องใช้เงินต้องยื่นใบใหม่`,
      input: 'textarea', inputPlaceholder: 'เหตุผลที่ยกเลิก (ส่งถึงผู้เบิกทางอีเมล)', inputAttributes: { maxlength: '1000' },
      inputValidator: (v: string) => (v?.trim() ? undefined : 'กรุณาระบุเหตุผลที่ยกเลิก'),
      confirmButtonText: 'ยกเลิกใบนี้',
    });
    if (!res.isConfirmed) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const saved = await putAction(formId, 'cancel', { remark: String(res.value).trim() });
      await showAlert({ icon: 'success', title: 'ยกเลิกคำขอแล้ว', text: 'แจ้งผู้เบิกทางอีเมลพร้อมเหตุผลแล้ว' });
      onSaved(saved);
    } catch (err) {
      showAlert({ icon: 'error', title: 'ยกเลิกไม่สำเร็จ', text: (err as Error).message });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const sendBackToVoucher = async () => {
    if (inFlight.current) return;
    const res = await showConfirm({
      title: 'ส่งกลับให้บัญชีแก้ตั้งเบิก?', text: `${detail?.form_id ?? ''} · เลขที่ตั้งเบิกตอนนี้ ${detail?.fin?.voucher_no || '-'}`,
      input: 'textarea', inputPlaceholder: 'แก้อะไร เช่น เลขที่ตั้งเบิกผิด', inputAttributes: { maxlength: '1000' },
      inputValidator: (v: string) => (v?.trim() ? undefined : 'กรุณาบอกว่าต้องแก้อะไร'),
    });
    if (!res.isConfirmed) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const saved = await putAction(formId, 'reject-voucher', { remark: String(res.value).trim() });
      await showSuccess('ส่งกลับให้บัญชีแก้แล้ว');
      onSaved(saved);
    } catch (err) {
      showAlert({ icon: 'error', title: 'ส่งกลับไม่สำเร็จ', text: (err as Error).message });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const sendReminder = async () => {
    if (inFlight.current) return;
    const res = await showConfirm({ title: 'ส่งอีเมลแจ้งเตือนเกินกำหนดถึงผู้เบิก?', text: detail?.form_id });
    if (!res.isConfirmed) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const r = await sendOverdueReminders([formId]);
      if (r.disabled) await showAlert({ icon: 'warning', title: 'อีเมลยังปิดอยู่ — ยังไม่ได้ส่ง' });
      else if (r.sent > 0) await showSuccess('ส่งแจ้งเตือนแล้ว');
      else await showAlert({ icon: 'info', title: 'ไม่ได้ส่งแจ้งเตือน', text: r.skipped.map(s => s.reason).join(', ') || undefined });
      load();
      setRefreshKey(k => k + 1);
      onChanged?.();
    } catch (err) {
      showAlert({ icon: 'error', title: 'ส่งแจ้งเตือนไม่สำเร็จ', text: (err as Error).message });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (error) return <NoAccess text={error} />;
  if (!detail) return <Panel title="รายละเอียดคำขอ"><div className="py-8"><MascotLoader text="กำลังโหลดรายละเอียด" size={80} /></div></Panel>;

  const atVoucher = detail.status === 'AWAITING_VOUCHER';
  const atPay = ['AWAITING_PAYMENT', 'AWAITING_CLEARING'].includes(detail.status);
  const canVoucher = atVoucher && can(perms, PERM.voucher);
  const canPay = atPay && can(perms, PERM.pay);
  const canReturn = (atVoucher || detail.status === 'AWAITING_PAYMENT') && can(perms, PERM.return);
  const canCancel = canCancelAdvance(detail.status, perms);
  const canRemind = can(perms, PERM.overdueRemind);
  const canVoucherBack = canSendVoucherBack(detail.status, perms);
  const canEditDocs = canEditDocNumbers(detail.status, perms);
  const canUseDate = canEditUseDate(detail.status, perms);

  const delOk = (folder: string) => canDeleteAdvFile({
    folder, status: detail.status,
    isOwner: isAdvRequester(detail, user?.employee_id ?? ''),
    isStaff: user?.is_finance === true || user?.role === 'a',
  });

  return (
    <>
      <PrintDocumentButton detail={detail} />
      <AdvanceSummary item={detail} detail={detail} />
      {detail.status === 'PENDING_APPROVAL' && <ShareApprovalLink detail={detail} />}
      <Panel title="ไฟล์แนบทุกขั้นตอน">
        <div className="grid gap-5 sm:grid-cols-2">
          <AttachmentPanel formId={formId} folder="request" canDelete={delOk('request')} refreshKey={refreshKey} />
          <AttachmentPanel formId={formId} folder="pay" canDelete={delOk('pay')} canUpload={canPay} refreshKey={refreshKey} />
          <AttachmentPanel formId={formId} folder="clear" canDelete={delOk('clear')} refreshKey={refreshKey} />
          <AttachmentPanel formId={formId} folder="related" canDelete={delOk('related')} refreshKey={refreshKey} />
          <AttachmentPanel formId={formId} folder="check" canDelete={delOk('check')} canUpload={(detail.status === 'AWAITING_REVIEW' && can(perms, PERM.close))
            || (detail.status === 'CLOSED_PENDING_PROOF' && canAttachExtraProof(perms))} refreshKey={refreshKey} />
        </div>
      </Panel>
      {pendingProofBanner(detail.status, detail.fin?.settle_amount) && (
        <p className="mb-4 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-sun-700">
          {pendingProofBanner(detail.status, detail.fin?.settle_amount)}
        </p>
      )}
      {detail.status === 'RETURNED' && (
        <p className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ตีกลับให้ผู้เบิกแก้ไข — รอผู้เบิกแก้ไขและส่งใหม่: {latestReturnRemark(detail.fin_logs) || '-'}
        </p>
      )}
      {(canReturn || canCancel || canVoucherBack || canEditDocs || canUseDate) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {canEditDocs && <EditDocNumbersButton detail={detail} onSaved={onSaved} />}
          {canUseDate && <EditUseDateButton detail={detail} onSaved={onSaved} />}
          {canVoucherBack && (
            <Button type="button" variant="outline" onClick={sendBackToVoucher} disabled={busy}
              className="border-amber-400 text-amber-700 hover:bg-amber-50 hover:text-amber-800">
              ส่งกลับให้บัญชีแก้ตั้งเบิก
            </Button>
          )}
          {canReturn && (
            <Button type="button" variant="outline" onClick={returnToRequester} disabled={busy}
              className="border-rose-400 text-rose-600 hover:bg-rose-50 hover:text-rose-700">
              ตีกลับให้ผู้เบิกแก้ไข
            </Button>
          )}
          {canCancel && (
            <Button type="button" variant="outline" onClick={cancelRequest} disabled={busy}
              className="border-slate-400 text-ink-700 hover:bg-slate-100">
              ตีกลับแบบยกเลิก
            </Button>
          )}
        </div>
      )}
      {detail.overdue && canRemind && (
        <div className="mb-4">
          <Button type="button" variant="outline" onClick={sendReminder} disabled={busy}>ส่งแจ้งเตือน</Button>
        </div>
      )}
      {canVoucher && <VoucherForm key={`v-${refreshKey}`} detail={detail} onSaved={onSaved} />}
      {canPay && <PayForm key={`pay-${refreshKey}`} detail={detail} onSaved={onSaved} />}
      {detail.status === 'CLEARING_APPROVAL' && clearQueue?.includes(detail.form_id) && (
        <ClearApprovalPanel key={`ca-${refreshKey}`} detail={detail} onSaved={onSaved} />
      )}
      {detail.status === 'CLEARING_APPROVAL' && clearQueue && !clearQueue.includes(detail.form_id) && (
        <>
          <p className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            รออนุมัติการเคลียร์จากหัวหน้า — ยังไม่ถึงคิวบัญชีตรวจ
          </p>
          <ShareClearApprovalLink detail={detail} />
        </>
      )}
      {/* คนที่ไม่มีสิทธิ์ตรวจหรือปิดรายการ เห็นแผงนี้แล้วกดอะไรไม่ได้ ไฟล์ที่เลือกก็ไม่ถูกส่ง ซ่อนไปเลย */}
      {detail.status === 'AWAITING_REVIEW' && (can(perms, PERM.clearingReview) || can(perms, PERM.close)) && (
        <ReviewPanel key={`rev-${refreshKey}`} detail={detail} onSaved={onSaved}
          canSendBack={can(perms, PERM.clearingReview)} canClose={can(perms, PERM.close)} />
      )}
      {detail.status === 'CLOSED_PENDING_PROOF' && canAttachExtraProof(perms) && (
        <ExtraProofPanel key={`xp-${refreshKey}`} detail={detail} onSaved={onSaved} />
      )}
      <LogList approvalLogs={detail.approval_logs} finLogs={detail.fin_logs} clearLogs={detail.clear_logs} />
    </>
  );
}

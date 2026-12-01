'use client';

import { useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { putAction, showAlert, showConfirm } from '../api';
import type { AdvanceDetail } from '../types';

// ถอยกลับมาแก้ได้จนกว่าบัญชีจะตั้งเบิก (ผู้ใช้สั่ง 01/12/2026) — BE ตรวจซ้ำว่าเป็นเจ้าของ / มีสิทธิ์อนุมัติจริง
export const BEFORE_VOUCHER = new Set(['PENDING_APPROVAL', 'AWAITING_VOUCHER']);

/**
 * ปุ่มส่งใบกลับไปให้ผู้เบิกแก้ ใช้เลขเดิม แก้แล้วกดส่งใหม่ = อนุมัติใหม่ตั้งแต่ขั้นแรก
 * owner → "ดึงกลับมาแก้ไข" (เหตุผลไม่บังคับ) · คนอื่น (ผู้อนุมัติ) → "ตีกลับให้แก้ไข" (ต้องใส่เหตุผล)
 */
export function BackToRequesterActions({ detail, isOwner, onSaved }: {
  detail: AdvanceDetail;
  isOwner: boolean;
  onSaved: (d: AdvanceDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  if (!BEFORE_VOUCHER.has(detail.status)) return null;

  const run = async () => {
    if (inFlight.current) return;
    const res = await showConfirm(isOwner
      ? {
        title: 'ดึงใบนี้กลับมาแก้?', text: `${detail.form_id} จะออกจากคิวอนุมัติ แก้เสร็จกดส่งใหม่ ใช้เลขเดิม แต่ต้องอนุมัติใหม่ตั้งแต่ขั้นแรก`,
        input: 'textarea', inputPlaceholder: 'แก้อะไร (ไม่ใส่ก็ได้)', inputAttributes: { maxlength: '1000' },
        confirmButtonText: 'ดึงกลับมาแก้',
      }
      : {
        title: 'ตีกลับให้ผู้เบิกแก้?', text: `${detail.form_id} จะกลับไปที่ผู้เบิก แก้แล้วส่งใหม่ได้เลย ไม่ต้องเปิดใบใหม่`,
        input: 'textarea', inputPlaceholder: 'ให้แก้อะไร', inputAttributes: { maxlength: '1000' },
        inputValidator: (v: string) => (v?.trim() ? undefined : 'บอกผู้เบิกหน่อยว่าให้แก้อะไร'),
        confirmButtonText: 'ตีกลับ',
      });
    if (!res.isConfirmed) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const remark = String(res.value ?? '').trim() || undefined;
      const saved = await putAction(detail.form_id, isOwner ? 'withdraw' : 'approver-return', { remark });
      await showAlert({ icon: 'success', title: isOwner ? 'ดึงกลับมาแล้ว แก้แล้วกดส่งใหม่ได้เลย' : 'ตีกลับให้ผู้เบิกแล้ว' });
      onSaved(saved);
    } catch (err) {
      showAlert({ icon: 'error', title: isOwner ? 'ดึงกลับไม่สำเร็จ' : 'ตีกลับไม่สำเร็จ', text: (err as Error).message });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-gray-700">
      <p className="min-w-0">
        {isOwner
          ? 'ข้อมูลผิด? ดึงกลับมาแก้ได้จนกว่าบัญชีจะตั้งเบิก ไม่ต้องยกเลิกแล้วเปิดเลขใหม่'
          : 'ข้อมูลไม่ถูกต้อง? ตีกลับให้ผู้เบิกแก้ได้จนกว่าบัญชีจะตั้งเบิก'}
      </p>
      <button type="button" onClick={run} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-60 cursor-pointer">
        <Undo2 className="h-4 w-4" /> {busy ? 'กำลังบันทึก...' : isOwner ? 'ดึงกลับมาแก้ไข' : 'ตีกลับให้แก้ไข'}
      </button>
    </div>
  );
}

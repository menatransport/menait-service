'use client';

import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { PettyClaim, PettyFund, PettySpec } from '@/app/finance/types-petty';
import { itemSummaryHtml, itemSummaryPart, pettyAttachmentsHtml, pettyPrintSetHtml, pettyVoucherHtml, pettyVoucherPart, receiptSubstituteHtml, travelRequestFormHtml, TRAVEL_FORM_TITLE } from '@/lib/finance/petty-voucher';
import { attachmentPagesHtml, openPrintWindow, type PrintFile } from '@/lib/finance/printShared';
import { printUnit } from '@/lib/finance/petty-spec';
import { printFolders, withPdfPages } from '@/lib/finance/petty-print-files';
import { showAlert } from '@/app/finance/api';
import { itemSummaryLabel, printsFor } from './approvals/model';

/** SET = ใบสำคัญจ่าย + ใบสรุปรายการในการพิมพ์ครั้งเดียว แบบ Advance (บัญชีพิมพ์ให้ทุกฝ่าย 2/12/2026) */
type Kind = 'SET' | 'ATTACHMENTS' | 'PETTY_VOUCHER' | 'RECEIPT_SUBSTITUTE' | 'ITEM_SUMMARY' | 'REQUEST_FORM';

/** เอกสารที่พิมพ์ได้มาจาก spec.prints ของประเภทนั้น (ตัดใบที่ print_when ไม่เข้าเงื่อนไข) — ประเภทที่ไม่มีใบรับรองก็ไม่ขึ้นปุ่ม · ใบสรุปรายการมีทุกประเภท */
export function PettyPrintButton({ claim, fund, spec, typeName, payeePosition }: {
  claim: PettyClaim;
  fund: PettyFund | null;
  spec: PettySpec;
  typeName: string;
  payeePosition?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const prints = printsFor(spec, claim);

  // ไฟล์แนบทุกขั้นตอน (ทุกช่องรวมใบชำระหนี้/QR) ต่อท้ายใบสรุปรายการ · PDF แปลงเป็นภาพทีละหน้า (2/12/2026)
  // โหลดไม่ได้ก็พิมพ์ตัวเอกสารไปก่อน
  async function attachments(): Promise<string> {
    try {
      const res = await fetch(`/api/uploads3?form_id=${encodeURIComponent(claim.form_id)}`, { cache: 'no-store' });
      if (!res.ok) return '';
      const data = await res.json().catch(() => ({ files: [] })) as { files?: (PrintFile & { key?: string })[] };
      const { folders, labels } = printFolders(spec, data.files ?? []);
      const files = await withPdfPages(data.files ?? [], async key => {
        const r = await fetch(`/api/uploads3?form_id=${encodeURIComponent(claim.form_id)}&key=${encodeURIComponent(key)}`, { cache: 'no-store' });
        return r.ok ? r.arrayBuffer() : null;
      });
      return attachmentPagesHtml(files, folders, labels);
    } catch {
      return '';
    }
  }

  async function print(kind: Kind) {
    if (!fund) {
      showAlert({ icon: 'error', title: 'ยังโหลดข้อมูลกองทุนไม่ได้', text: 'ลองโหลดหน้าใหม่อีกครั้ง' });
      return;
    }
    setBusy(true);
    try {
      const opts = {
        claim, fund, typeName, payeePosition, unit: printUnit(spec),
        logoUrl: `${window.location.origin}/mena.png`,
      };
      const html = kind === 'SET'
        ? pettyPrintSetHtml([pettyVoucherPart(opts), itemSummaryPart({ ...opts, spec, attachmentsHtml: await attachments() })])
        : kind === 'ATTACHMENTS' ? pettyAttachmentsHtml(claim, await attachments())
        : kind === 'PETTY_VOUCHER' ? pettyVoucherHtml(opts)
        : kind === 'RECEIPT_SUBSTITUTE' ? receiptSubstituteHtml(opts)
        : kind === 'REQUEST_FORM' ? travelRequestFormHtml(opts)
        : itemSummaryHtml({ ...opts, spec, attachmentsHtml: await attachments() });
      if (!openPrintWindow(html)) {
        showAlert({ icon: 'warning', title: 'เบราว์เซอร์บล็อกหน้าต่างพิมพ์',
          text: 'อนุญาต pop-up ของเว็บนี้แล้วลองอีกครั้ง' });
      }
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  const item = (kind: Kind, label: string) => (
    <button type="button" onClick={() => print(kind)} disabled={busy}
      className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50 disabled:opacity-50">
      {label}
    </button>
  );

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(v => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
        <Printer className="h-4 w-4" /> {busy ? 'กำลังเตรียม…' : 'พิมพ์เอกสาร'}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {prints.includes('PETTY_VOUCHER') && item('SET', 'พิมพ์ทั้ง 2 ใบ (ใบสำคัญจ่าย + ใบสรุปรายการ)')}
          {prints.includes('PETTY_VOUCHER') && <div className="my-1 border-t border-slate-100" />}
          {prints.includes('PETTY_VOUCHER') && item('PETTY_VOUCHER', 'ใบสำคัญจ่ายเงินสดย่อย')}
          {prints.includes('RECEIPT_SUBSTITUTE') && item('RECEIPT_SUBSTITUTE', 'ใบรับรองแทนใบเสร็จรับเงิน')}
          {item('ITEM_SUMMARY', itemSummaryLabel(spec))}
          {prints.includes('REQUEST_FORM') && item('REQUEST_FORM', TRAVEL_FORM_TITLE)}
          {item('ATTACHMENTS', 'ไฟล์แนบทุกขั้นตอน (ทุกไฟล์)')}
          {prints.includes('DD') && (
            <span className="block px-3 py-1.5 text-left text-xs text-ink-400">
              ใบรับสินค้า (DD) — อยู่ในงานถัดไป
            </span>
          )}
        </div>
      )}
    </div>
  );
}

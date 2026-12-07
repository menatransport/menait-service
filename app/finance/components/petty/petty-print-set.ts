import type { PettyClaim, PettyFund, PettySpec } from '@/app/finance/types-petty';
import { itemSummaryPart, pettyVoucherPart, type PettyDocPart } from '@/lib/finance/petty-voucher';
import { attachmentPagesHtml, type PrintFile } from '@/lib/finance/printShared';
import { printUnit } from '@/lib/finance/petty-spec';
import { printFolders, withPdfPages } from '@/lib/finance/petty-print-files';
import { printsFor } from './approvals/model';

// ไฟล์แนบทุกขั้นตอน (ทุกช่องรวมใบชำระหนี้/QR) ต่อท้ายใบสรุปรายการ · PDF แปลงเป็นภาพทีละหน้า (2/12/2026)
// โหลดไม่ได้ก็พิมพ์ตัวเอกสารไปก่อน
export async function claimAttachmentsHtml(claim: PettyClaim, spec: PettySpec): Promise<string> {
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

/** ชุดพิมพ์ของใบหนึ่งใบ: ใบสำคัญจ่าย (ถ้าประเภทนั้นพิมพ์) + ใบสรุปรายการ · ไฟล์แนบต่อท้ายเมื่อขอ */
export async function claimSetParts({ claim, fund, spec, typeName, payeePosition, withAttachments }: {
  claim: PettyClaim; fund: PettyFund; spec: PettySpec; typeName: string;
  payeePosition?: string | null; withAttachments: boolean;
}): Promise<PettyDocPart[]> {
  const opts = { claim, fund, typeName, payeePosition, unit: printUnit(spec), logoUrl: `${window.location.origin}/mena.png` };
  const attachmentsHtml = withAttachments ? await claimAttachmentsHtml(claim, spec) : '';
  return [
    ...(printsFor(spec, claim).includes('PETTY_VOUCHER') ? [pettyVoucherPart(opts)] : []),
    itemSummaryPart({ ...opts, spec, attachmentsHtml }),
  ];
}

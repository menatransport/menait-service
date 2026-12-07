'use client';

import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { PettyClaim, PettyExpenseType, PettyFund } from '@/app/finance/types-petty';
import { pettyPrintSetHtml, type PettyDocPart } from '@/lib/finance/petty-voucher';
import { openPrintWindow } from '@/lib/finance/printShared';
import { showAlert } from '../../../api';
import { getClaim } from '../../../petty-api';
import { pettyConfirm } from '../petty-confirm';
import { claimSetParts } from '../petty-print-set';
import { BTN_VIEW } from './ui';

const BATCH = 5;

/** พิมพ์ใบสำคัญจ่าย + ใบสรุปรายการของหลายใบในการพิมพ์ครั้งเดียว เรียงตามลำดับที่เห็นบนจอ (ผู้ใช้ขอ 7/12/2026)
 *  ไฟล์แนบไม่ต่อท้ายเป็นค่าเริ่มต้น — 30 ใบพร้อมรูปหน้าเยอะและโหลดช้า ติ๊กเอาได้ในกล่องยืนยัน */
export function BulkPrintButton({ claims, types, funds }: {
  claims: PettyClaim[]; types: PettyExpenseType[]; funds: PettyFund[];
}) {
  const [progress, setProgress] = useState<string | null>(null);

  async function run() {
    if (claims.length === 0) return;
    const res = await pettyConfirm({
      title: `พิมพ์ ${claims.length} ใบ`,
      text: 'ใบสำคัญจ่าย + ใบสรุปรายการ ของทุกใบที่เลือก ในการพิมพ์ครั้งเดียว',
      input: 'checkbox', inputValue: 0, inputPlaceholder: 'แนบไฟล์ทุกขั้นตอนต่อท้ายแต่ละใบ (ช้ากว่า)',
      confirmButtonText: 'พิมพ์', cancelButtonText: 'ยกเลิก',
    }) as { isConfirmed?: boolean; value?: number };
    if (!res?.isConfirmed) return;
    const withAttachments = res.value === 1;

    const parts: PettyDocPart[][] = new Array(claims.length);
    const failed: string[] = [];
    let done = 0;
    setProgress(`0/${claims.length}`);
    try {
      for (let i = 0; i < claims.length; i += BATCH) {
        await Promise.all(claims.slice(i, i + BATCH).map(async (c, j) => {
          try {
            const full = await getClaim(c.form_id);
            const type = types.find(t => t.code === full.expense_type);
            const fund = funds.find(f => f.id === full.fund_id);
            if (!type || !fund) throw new Error('ไม่พบประเภทหรือวงเงิน');
            parts[i + j] = await claimSetParts({ claim: full, fund, spec: type.spec, typeName: type.name_th, withAttachments });
          } catch {
            failed.push(c.form_id);
          } finally {
            setProgress(`${++done}/${claims.length}`);
          }
        }));
      }
      const all = parts.filter(Boolean).flat();
      if (all.length === 0) {
        showAlert({ icon: 'error', title: 'เตรียมเอกสารไม่สำเร็จ', text: `โหลดใบไม่ได้: ${failed.join(', ')}` });
        return;
      }
      if (!openPrintWindow(pettyPrintSetHtml(all))) {
        showAlert({ icon: 'warning', title: 'เบราว์เซอร์บล็อกหน้าต่างพิมพ์', text: 'อนุญาต pop-up ของเว็บนี้แล้วลองอีกครั้ง' });
      } else if (failed.length) {
        showAlert({ icon: 'warning', title: `พิมพ์ได้ ${claims.length - failed.length} จาก ${claims.length} ใบ`,
          text: `ใบที่โหลดไม่ได้ ต้องพิมพ์แยก: ${failed.join(', ')}` });
      }
    } finally {
      setProgress(null);
    }
  }

  return (
    <button type="button" onClick={() => void run()} disabled={progress !== null || claims.length === 0} className={BTN_VIEW}>
      <Printer className="h-4 w-4" /> {progress ? `กำลังเตรียม ${progress}` : `พิมพ์ที่เลือก (${claims.length})`}
    </button>
  );
}

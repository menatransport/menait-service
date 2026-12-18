'use client';

import { clearSubmittedTitle } from '@/lib/finance/historyLog';
import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MAX_CLEAR_ITEMS, carryOverDefaults, invalidNumberErrors, rowTotals, savedAmount, sumItems, validateItems } from '@/lib/finance/clearItems';
import { formatDateThaiShort } from '@/lib/finance/dates';
import { clearNeedsSlip, clearSlipMissing, computeSettle, formatBaht, parseAmount, settleLabel } from '@/lib/finance/status';
import { fetchJson, putAction, showAlert, showConfirm, uploadFiles, showSuccess } from '../api';
import { browserStore, clearClearDraft, loadClearDraft, saveClearDraft } from '@/lib/finance/clearDraft';
import { CLEAR_ATTACHMENT_REQUIRED } from '../labels';
import type { AdvanceDetail, AttachmentFile } from '../types';
import { ClearItemDialog, toRow, type DraftRow } from './ClearItemDialog';
import { DateField } from './DateField';
import { FilePicker } from './FilePicker';
import { Panel } from './FinanceShell';

let rowSeq = 0;
const nextId = () => ++rowSeq;
const newRow = (d: { expense_date: string; vehicle: string }): DraftRow => ({ id: nextId(), ...d, has_receipt: true, description: '', a: '', d: '' });
const numStr = (n: number) => (n === 0 ? '' : String(n));

export function ClearForm({ detail, onSaved, filesKey = 0 }: {
  detail: AdvanceDetail; onSaved: (d: AdvanceDetail) => void;
  /** เปลี่ยนเมื่อไฟล์แนบถูกลบ/เพิ่มจากแผงไฟล์แนบ → นับไฟล์เดิมใหม่ */
  filesKey?: number;
}) {
  const fin = detail.fin!;
  const [clearDate, setClearDate] = useState(fin.clear_date ?? '');
  const [rows, setRows] = useState<DraftRow[]>(() =>
    fin.clear_items?.length
      ? fin.clear_items.map(i => ({
        id: nextId(),
        expense_date: i.expense_date, vehicle: i.vehicle ?? '', has_receipt: i.has_receipt, description: i.description,
        // old rows may carry VAT: ยอดเงิน = the saved total, re-sent as A = total, B = 0 (sums stay identical)
        a: numStr(savedAmount(i)), d: numStr(i.wht_amount),
      }))
      : []);
  const [settleDate, setSettleDate] = useState(fin.settle_date ?? '');
  const [remark, setRemark] = useState(fin.remark ?? '');
  // ร่างที่ยังไม่ส่งเก็บในเบราว์เซอร์นี้ — กดบันทึกในป๊อปอัปแล้วรีเฟรชข้อมูลไม่หาย (ADV-2611-076, 18/12/2026)
  const draftBase = fin.clear_submitted_at ?? '';
  const [touched, setTouched] = useState(false);
  const [draftAt, setDraftAt] = useState<string | null>(null);
  useEffect(() => {
    const d = loadClearDraft(browserStore(), detail.form_id, draftBase);
    if (!d) return;
    setRows(d.rows.map(r => ({ id: nextId(), ...r })));
    setClearDate(d.clearDate);
    setSettleDate(d.settleDate);
    setRemark(d.remark);
    setDraftAt(d.savedAt);
  }, [detail.form_id, draftBase]);
  useEffect(() => {
    if (!touched) return;
    const savedAt = new Date().toISOString();
    saveClearDraft(browserStore(), detail.form_id, {
      base: draftBase, clearDate, settleDate, remark, savedAt,
      rows: rows.map(r => ({ expense_date: r.expense_date, vehicle: r.vehicle, has_receipt: r.has_receipt, description: r.description, a: r.a, d: r.d })),
    });
    setDraftAt(savedAt);
  }, [touched, rows, clearDate, settleDate, remark, detail.form_id, draftBase]);
  const discardDraft = async () => {
    const ok = (await showConfirm({ icon: 'warning', title: 'ล้างร่างที่ยังไม่ส่ง?', text: 'รายการจะกลับเป็นข้อมูลที่ส่งเคลียร์ไว้ล่าสุด', confirmButtonText: 'ล้างร่าง' })) as { isConfirmed?: boolean } | undefined;
    if (!ok?.isConfirmed) return;
    clearClearDraft(browserStore(), detail.form_id);
    window.location.reload();
  };
  const [files, setFiles] = useState<File[]>([]);
  const [relatedFiles, setRelatedFiles] = useState<File[]>([]);
  const [existingRelated, setExistingRelated] = useState(0);
  const [saving, setSaving] = useState(false);
  const [existingClear, setExistingClear] = useState(0);
  const [uploadedNow, setUploadedNow] = useState(0);
  useEffect(() => {
    fetchJson<{ files?: AttachmentFile[] } | AttachmentFile[]>(`/api/uploads3?form_id=${encodeURIComponent(detail.form_id)}`)
      .then(data => {
        const list = Array.isArray(data) ? data : data.files ?? [];
        setExistingClear(list.filter(f => f.folder === 'clear').length);
        setExistingRelated(list.filter(f => f.folder === 'related').length);
      })
      .catch(() => { setExistingClear(0); setExistingRelated(0); });
  }, [detail.form_id, filesKey]);

  /** popup state: a NEW item (appended on save) or an existing one being edited */
  const [editor, setEditor] = useState<{ key: number; index: number; isNew: boolean; row: DraftRow } | null>(null);
  const openNew = (list: DraftRow[]) => setEditor({ key: nextId(), index: list.length, isNew: true, row: newRow(carryOverDefaults(list)) });
  const openEdit = (i: number) => setEditor({ key: nextId(), index: i, isNew: false, row: rows[i] });
  const saveItem = (row: DraftRow, addNext: boolean) => {
    const next = editor?.isNew ? [...rows, row] : rows.map(r => (r.id === row.id ? row : r));
    setRows(next);
    setTouched(true);
    if (addNext && next.length < MAX_CLEAR_ITEMS) openNew(next);
    else setEditor(null);
  };

  const itemRows = rows.map(toRow);
  const totals = sumItems(itemRows);
  const actualNum = totals.e;
  const settle = computeSettle(fin.amount_paid ?? 0, actualNum);
  const needsSlip = clearNeedsSlip(settle);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearDate) return showAlert({ icon: 'warning', title: 'กรุณาระบุวันที่ส่งเอกสารเคลียร์' });
    const itemErrors = [...invalidNumberErrors(rows, parseAmount), ...validateItems(itemRows)];
    if (itemErrors.length) return showAlert({ icon: 'warning', title: 'กรุณาตรวจรายการค่าใช้จ่าย', text: itemErrors.slice(0, 5).join('\n') });
    if (settle !== null && settle > 0 && !settleDate) {
      return showAlert({ icon: 'warning', title: 'มียอดต้องคืนบริษัท', text: 'กรุณาระบุวันที่โอนเงินคืนบริษัท' });
    }
    if (clearSlipMissing({ settle, newFiles: files.length, existingFiles: existingClear, priorSettle: fin.settle_amount, uploadedNow })) {
      return showAlert({ icon: 'warning', title: CLEAR_ATTACHMENT_REQUIRED });
    }
    const ok: any = await showConfirm({
      icon: 'question', title: 'ยืนยันส่งเคลียร์เงิน',
      text: `ยอดใช้จริง ${formatBaht(totals.e)} บาท (${rows.length} รายการ) — ส่งแล้วแก้ไขไม่ได้ จนกว่าบัญชีจะส่งกลับแก้ไข`,
      confirmButtonText: 'ส่งเคลียร์เงิน',
    });
    if (!ok?.isConfirmed) return;
    setSaving(true);
    try {
      const failed = await uploadFiles(detail.form_id, files, 'clear');
      if (failed.length) {
        await showAlert({ icon: 'error', title: 'อัปโหลดไฟล์ไม่สำเร็จ ยังไม่ได้ส่งเคลียร์', text: failed.join(', ') });
        return;
      }
      // Uploaded files now exist server-side: count them so a retry after a failed save does not re-upload duplicates.
      setExistingClear(n => n + files.length);
      setUploadedNow(n => n + files.length);
      setFiles([]);
      // เอกสารที่เกี่ยวข้อง (optional): keep only the files that failed, so a retry uploads just those
      const failedRelated = await uploadFiles(detail.form_id, relatedFiles, 'related');
      setExistingRelated(n => n + relatedFiles.length - failedRelated.length);
      setRelatedFiles(fs => fs.filter(f => failedRelated.includes(f.name)));
      if (failedRelated.length) {
        await showAlert({ icon: 'error', title: 'อัปโหลดเอกสารที่เกี่ยวข้องไม่สำเร็จ ยังไม่ได้ส่งเคลียร์', text: failedRelated.join(', ') });
        return;
      }
      const saved = await putAction(detail.form_id, 'clear', {
        clear_date: clearDate,
        items: itemRows.map(r => ({
          expense_date: r.expense_date,
          vehicle: r.vehicle.trim() || null,
          has_receipt: r.has_receipt,
          description: r.description.trim(),
          amount_before_vat: r.amount_before_vat ?? 0,
          vat_amount: r.vat_amount ?? 0,
          wht_amount: r.wht_amount ?? 0,
        })),
        settle_date: settle !== null && settle > 0 ? settleDate : null,
        remark,
      });
      await showSuccess(clearSubmittedTitle(saved?.status));
      clearClearDraft(browserStore(), detail.form_id);
      onSaved(saved);
    } catch (err) {
      showAlert({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="เคลียร์เงิน (ผู้เบิกกรอก)">
      {editor && (
        <ClearItemDialog key={editor.key} initial={editor.row} index={editor.index} isNew={editor.isNew}
          canAddNext={rows.length + 1 < MAX_CLEAR_ITEMS} onSave={saveItem} onCancel={() => setEditor(null)} />
      )}
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {draftAt && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:col-span-2">
            <span>ร่างที่ยังไม่ส่ง เก็บไว้ในเครื่องนี้แล้ว — ข้อมูลจะถึงบัญชีเมื่อกด <b>ส่งเคลียร์เงิน</b></span>
            <button type="button" className="underline disabled:opacity-50" disabled={saving} onClick={discardDraft}>ล้างร่าง</button>
          </div>
        )}
        <label className="space-y-1 text-sm">วันที่ส่งเอกสารเคลียร์ *
          <DateField value={clearDate} onChange={v => { setClearDate(v); setTouched(true); }} disabled={saving} />
        </label>
        <div className="space-y-1 text-sm">
          <p>ยอดใช้จริง (บาท) — รวมสุทธิจากรายการ</p>
          <p className="rounded-xl border bg-gray-50 px-4 py-2.5 font-semibold">{formatBaht(totals.e)}</p>
        </div>
        <div className="sm:col-span-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm">รายการค่าใช้จ่าย * <span className="text-xs text-gray-500">(1–{MAX_CLEAR_ITEMS} รายการ)</span></p>
            <Button type="button" variant="outline" size="sm" disabled={saving || rows.length >= MAX_CLEAR_ITEMS} onClick={() => openNew(rows)}>
              <Plus className="mr-1 h-4 w-4" /> เพิ่มรายการ
            </Button>
          </div>
          {rows.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm text-gray-500">ยังไม่มีรายการ — กด + เพิ่มรายการ ทีละใบเสร็จ</div>
          ) : (
            <ul className="divide-y rounded-xl border">
              {rows.map((r, i) => (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50">
                  <button type="button" disabled={saving} onClick={() => openEdit(i)}
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-left">
                    <span className="w-6 text-gray-500">{i + 1}</span>
                    <span className="whitespace-nowrap text-gray-600">{formatDateThaiShort(r.expense_date)}</span>
                    {r.vehicle && r.vehicle !== '-' && <span className="max-w-[12rem] truncate rounded bg-gray-100 px-1.5 text-xs text-gray-700">{r.vehicle}</span>}
                    <span className="min-w-0 flex-1 truncate basis-40">{r.description}</span>
                    <span className="ml-auto w-full text-right font-semibold tabular-nums sm:w-28">{formatBaht(rowTotals(itemRows[i]).net)}</span>
                  </button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`แก้ไขรายการที่ ${i + 1}`} disabled={saving} onClick={() => openEdit(i)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`ลบรายการที่ ${i + 1}`} disabled={saving}
                    onClick={() => { setRows(rs => rs.filter(x => x.id !== r.id)); setTouched(true); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex items-center justify-between text-sm">
            <span className="text-gray-600">รวม {rows.length} รายการ</span>
            <span className="font-semibold">ยอดใช้จริง <span className="tabular-nums text-brand-700">{formatBaht(totals.e)}</span> บาท</span>
          </div>
        </div>
        <div className="space-y-1 text-sm">
          <p>รับคืน (เบิกเพิ่ม) — คำนวณอัตโนมัติ</p>
          <p className={`rounded-xl border px-4 py-2.5 font-semibold ${settle !== null && settle < 0 ? 'text-orange-700' : 'text-brand-600'}`}>
            {settle === null ? '-' : `${settleLabel(settle)} ${formatBaht(Math.abs(settle))}`}
          </p>
        </div>
        {settle !== null && settle > 0 && (
          <label className="space-y-1 text-sm">วันที่โอนเงินคืนบริษัท *
            <DateField value={settleDate} onChange={v => { setSettleDate(v); setTouched(true); }} disabled={saving} />
          </label>
        )}
        {settle !== null && settle < 0 && (
          <p className="text-xs text-orange-700 sm:col-span-2">ใช้เกินยอดที่เบิก การเงินจะโอนส่วนต่างให้และบันทึกวันที่โอนตอนตรวจ</p>
        )}
        <label className="space-y-1 text-sm sm:col-span-2">หมายเหตุ
          <Textarea value={remark} onChange={e => { setRemark(e.target.value); setTouched(true); }} disabled={saving} />
        </label>
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm">แนบสลิปโอนเงิน {needsSlip ? '*' : <span className="text-gray-500">(ไม่บังคับ ต้องแนบเฉพาะกรณีคืนเงินบริษัท)</span>}</p>
          {existingClear > 0 && <p className="text-xs text-gray-500">มีไฟล์แนบแล้ว {existingClear} ไฟล์ (แนบเพิ่มได้)</p>}
          <FilePicker files={files} onChange={setFiles} disabled={saving} />
        </div>
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm">แนบเอกสารที่เกี่ยวข้อง <span className="text-gray-500">(ไม่บังคับ)</span></p>
          {existingRelated > 0 && <p className="text-xs text-gray-500">มีไฟล์แนบแล้ว {existingRelated} ไฟล์ (แนบเพิ่มได้)</p>}
          <FilePicker files={relatedFiles} onChange={setRelatedFiles} disabled={saving} />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={saving} className="w-full h-11 rounded-xl bg-linear-to-r from-brand-600 to-brand-500 hover:from-brand-700 hover:to-brand-600 text-white font-semibold shadow-md hover:shadow-lg transition-all disabled:opacity-60">
            {saving ? 'กำลังบันทึก...' : 'ส่งเคลียร์เงิน'}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

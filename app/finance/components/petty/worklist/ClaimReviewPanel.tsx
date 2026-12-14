'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { PettyClaim } from '@/app/finance/types-petty';
import { formatBaht } from '@/lib/finance/status';
import { showAlert, showSuccess } from '../../../api';
import { reviewClaim, setClaimWht } from '../../../petty-api';
import { Panel } from '../../FinanceShell';
import { PRIMARY_BTN } from './RoundVoucherForm';
import { pettyReview } from '../petty-confirm';
import { WHT_RATES, netAmount, restoreWht, whtAmountOf, whtBaseProblem } from '@/lib/finance/petty-wht';

/**
 * บัญชีตรวจทีละใบ — หน้าตาแบบ ReviewPanel ของ Advance: สรุปยอด · ปุ่มหลักเต็มแถว · เส้นคั่น · เหตุผล + ส่งกลับแก้ไข
 * ทุกปุ่มมีป๊อปอัปทบทวนก่อนบันทึก (กติกาเดียวกับ Advance)
 */
export function ClaimReviewPanel({ claim, needsDd, onSaved }: { claim: PettyClaim; needsDd: boolean; onSaved: () => void }) {
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const missingDd = needsDd && !claim.dd_no;
  // หัก ณ ที่จ่าย: ผู้เบิกไม่ใส่ → บัญชีเติม/แก้เองได้ ไม่ต้องส่งกลับ (feedback 14/12/2026)
  const restored = restoreWht(claim);
  const [whtBase, setWhtBase] = useState(restored.base);
  const [whtRate, setWhtRate] = useState<number | null>(restored.rate);
  const amount = Number(claim.amount) || 0;
  const currentWht = Number(claim.wht_amount ?? 0);
  const whtError = whtBaseProblem(whtBase, amount, whtRate);
  const nextWht = whtError ? 0 : whtAmountOf(whtBase, whtRate);
  const whtChanged = !whtError && (restored.legacyAmount > 0 && !whtRate ? false : nextWht !== currentWht);

  const saveWht = async () => {
    if (!(await pettyReview({
      title: nextWht > 0 ? 'บันทึกหัก ณ ที่จ่าย?' : 'ยกเลิกหัก ณ ที่จ่าย?',
      rows: [['เลขที่ใบเบิก', claim.form_id], ['ยอดใบ (บาท)', formatBaht(amount)],
        ['หัก ณ ที่จ่าย (บาท)', `${formatBaht(currentWht)} → ${formatBaht(nextWht)}`],
        ['จ่ายสุทธิ (บาท)', formatBaht(netAmount(amount, nextWht))]],
      note: 'ยอดใบและวงเงินไม่เปลี่ยน · ใบพิมพ์และ Excel รอบใช้ยอดสุทธิใหม่ · ประวัติเก็บค่าเดิมไว้',
      confirmButtonText: 'ยืนยันบันทึก',
    }))) return;
    setSaving(true);
    try {
      await setClaimWht(claim.form_id, nextWht > 0
        ? { wht_amount: nextWht, wht_base: Number(whtBase), wht_rate: whtRate }
        : { wht_amount: 0 });
      await showSuccess('บันทึกหัก ณ ที่จ่ายแล้ว');
      onSaved();
    } catch (err) {
      showAlert({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const pass = async () => {
    if (!(await pettyReview({
      title: 'ยืนยันตรวจผ่าน?',
      rows: [['เลขที่ใบเบิก', claim.form_id], ['ยอดเงิน (บาท)', formatBaht(claim.amount)], ['เลขที่ DD', claim.dd_no]],
      warning: missingDd ? 'ใบนี้ยังไม่มีเลข DD' : null,
      note: 'ผ่านครบทุกใบแล้ว ตั้งเบิกได้ในหน้ารอบ (กล่องตรวจและตั้งเบิก)',
      confirmButtonText: 'ยืนยันตรวจผ่าน',
    }))) return;
    setSaving(true);
    try {
      await reviewClaim(claim.form_id, true);
      await showSuccess('ตรวจผ่านแล้ว');
      onSaved();
    } catch (err) {
      showAlert({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const sendBack = async () => {
    if (!remark.trim()) return showAlert({ icon: 'warning', title: 'กรุณาระบุเหตุผลที่ส่งกลับ' });
    if (!(await pettyReview({
      title: 'ส่งกลับให้ผู้เปิดใบแก้ไข?',
      rows: [['เลขที่ใบเบิก', claim.form_id], ['เหตุผลที่ส่งกลับ', remark.trim()]],
      note: 'ผู้เปิดใบแก้แล้วส่งกลับมาที่บัญชีได้เลย ไม่ต้องผ่านหัวหน้าอีก',
      confirmButtonText: 'ยืนยันส่งกลับ', danger: true,
    }))) return;
    setSaving(true);
    try {
      await reviewClaim(claim.form_id, false, remark.trim());
      setRemark('');
      await showSuccess('ส่งกลับแก้ไขแล้ว');
      onSaved();
    } catch (err) {
      showAlert({ icon: 'error', title: 'ส่งกลับไม่สำเร็จ', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="บัญชีตรวจ">
      <div className="space-y-4">
        <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm">
          ยอดเงิน <span className="font-semibold">{formatBaht(claim.amount)}</span> บาท
          {' · '}เลขที่ DD {claim.dd_no ? <span className="font-semibold">{claim.dd_no}</span>
            : <span className={missingDd ? 'font-medium text-rose-600' : 'text-gray-500'}>{missingDd ? 'ยังไม่มี' : '-'}</span>}
          {' · '}หัก ณ ที่จ่าย {currentWht > 0
            ? <><span className="font-semibold">{formatBaht(currentWht)}</span> · จ่ายสุทธิ <span className="font-semibold">{formatBaht(netAmount(amount, currentWht))}</span></>
            : <span className="text-gray-500">ไม่หัก</span>}
        </p>
        <div className="space-y-1.5">
          <label htmlFor="review-wht" className="block text-sm">ยอดก่อนหัก ณ ที่จ่าย (บาท)</label>
          <div className="flex items-center gap-2">
            <input id="review-wht" value={whtBase} disabled={saving} inputMode="decimal" placeholder="0.00"
              onChange={e => setWhtBase(e.target.value)} aria-invalid={!!whtError}
              className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-right text-sm tabular-nums focus:border-brand-600 focus:outline-none" />
            {WHT_RATES.map(r => {
              const picked = whtRate === r.rate;
              return (
                <button key={r.rate} type="button" aria-pressed={picked} title={r.label} disabled={saving}
                  onClick={() => {
                    if (picked) { setWhtRate(null); return; }
                    setWhtRate(r.rate);
                    if (!whtBase.trim()) setWhtBase(amount.toFixed(2));
                  }}
                  className={`h-10 shrink-0 rounded-xl border px-3 text-sm ${picked ? 'border-brand-600 bg-brand-50 font-semibold text-brand-800' : 'border-gray-200 bg-white text-ink-700 hover:border-brand-600/40'}`}>
                  {r.label.split(' ')[0]}
                </button>
              );
            })}
          </div>
          <p className={`text-xs ${whtError ? 'text-rose-600' : 'text-ink-500'}`}>
            {whtError ?? (nextWht > 0 ? `หัก ${formatBaht(nextWht)} บาท · จ่ายสุทธิ ${formatBaht(netAmount(amount, nextWht))} บาท` : 'ไม่หัก · ใส่ยอดก่อนหัก แล้วเลือก 1% ค่าขนส่ง หรือ 3% ค่าบริการ')}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => void saveWht()} disabled={saving || !whtChanged}
              className="h-9 rounded-xl text-sm">บันทึกหัก ณ ที่จ่าย</Button>
            {(currentWht > 0 || !!whtRate) && (
              <Button type="button" variant="ghost" disabled={saving}
                onClick={() => { setWhtBase(''); setWhtRate(null); }} className="h-9 rounded-xl text-sm text-ink-500">ไม่หัก</Button>
            )}
          </div>
        </div>
        <Button type="button" onClick={pass} disabled={saving} className={PRIMARY_BTN}>ตรวจผ่าน</Button>
        <div className="space-y-2 border-t border-gray-100 pt-4">
          <label className="block space-y-1 text-sm">เหตุผลที่ส่งกลับแก้ไข
            <Textarea value={remark} onChange={e => setRemark(e.target.value)} disabled={saving} maxLength={1000}
              placeholder="เช่น ใบชั่งเบลอ อ่านเลขบัตรไม่ออก" />
          </label>
          <Button type="button" variant="outline" onClick={sendBack} disabled={saving}
            className="h-11 w-full rounded-xl border-orange-300 text-sun-700 hover:bg-orange-50">
            ส่งกลับแก้ไข
          </Button>
        </div>
      </div>
    </Panel>
  );
}

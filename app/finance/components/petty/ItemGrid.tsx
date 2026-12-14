'use client';

import { Fragment, useRef } from 'react';
import { ListPlus, Plus, Trash2, Truck } from 'lucide-react';
import type { PettySpec } from '@/app/finance/types-petty';
import { claimTotal, rowTotal, type PettyItemDraft } from '@/lib/finance/petty-items';
import { addsByTruck, fieldApplies, itemFields, itemTruckField, nextItem } from '@/lib/finance/petty-spec';
import { fleetAt } from '@/app/finance/petty-api';
import { applyDriver, applyFleet } from '@/lib/finance/petty-driver-fill';
import { hasTrailer, splitPlate, withTail } from '@/lib/finance/petty-truck-plate';
import { DriverPicker } from './DriverPicker';
import { TirePositionPicker } from './TirePositionPicker';
import { TruckPicker } from './TruckPicker';
import { PettySelect } from './PettySelect';
import { DateField } from '../DateField';
import { Button, FIELD_SM, Req } from './ui';

type Row = PettyItemDraft & Record<string, unknown>;
type Field = ReturnType<typeof itemFields>[number];

export type DupHint = { line_no: number; level: 'hard' | 'soft'; message: string; form_id?: string | null };

const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2 });
const TH = 'px-3 py-2.5 text-left text-xs font-medium text-ink-500 whitespace-nowrap';
/** มือถือ: แถวกลายเป็นการ์ดซ้อน (grid 2 คอลัมน์) · จอใหญ่: ตารางปกติ — DOM ชุดเดียว */
const CELL = 'sm:table-cell sm:px-3 sm:py-2 sm:align-middle';
const MOBILE_LABEL = 'mb-1 block text-[11px] font-medium text-ink-500 sm:hidden';
const CELL_LABEL = 'mb-1.5 block text-xs font-medium text-gray-700';
const CELL_INPUT = `${FIELD_SM} h-10 w-full`;
/**
 * การ์ดรายการ (ผู้ใช้สั่ง 2/12/2026 "กรอกง่ายและยังทางการ"): ช่องเรียงกริดคอลัมน์เท่ากัน ตัดบรรทัดเองตามความกว้าง
 * ไม่เลื่อนซ้าย-ขวา ป้ายไม่ถูกตัด · ช่องข้อความยาว (รถ คนขับ รายการที่ทำ ตำแหน่งยาง) กว้าง 2 ช่อง · ตัวเลขชิดขวา
 */
const WIDE_KEYS = new Set(['driver_name', 'remark', 'reason']);
const isWide = (f: { key: string; type: string }) => WIDE_KEYS.has(f.key) || f.type === 'tire_positions';

/**
 * รายการของใบเบิก
 * - กรอก (หน้าเปิดใบ): หนึ่งรายการ = หนึ่งบล็อก มีแถบหัว "รายการที่ n · รวม · ลบ" แล้วช่องเรียงเป็นกริดตัดบรรทัดเอง
 *   ไม่ต้องเลื่อนซ้ายขวาแม้ประเภทมีช่องเยอะ (ค่ายาง 11 ช่อง) — Bew 30/10/2026
 * - อ่านอย่างเดียว (หน้ารายละเอียด): ตารางปกติ อ่านเทียบกันหลายแถวได้
 */
export function ItemGrid({ spec, rows, onChange, onAddMany, dups = [], readOnly = false }: {
  spec: PettySpec;
  rows: Row[];
  onChange: (rows: Row[]) => void;
  onAddMany?: () => void;
  dups?: DupHint[];
  readOnly?: boolean;
}) {
  const byTruck = addsByTruck(spec);  // ค่าใช้จ่ายทั่วไป: รถไม่บังคับ → เพิ่มเป็นแถวธรรมดา
  const manyLabel = byTruck ? 'เพิ่มหลายคัน' : 'เพิ่มหลายรายการ';
  // 'truck' มีช่องของตัวเอง ส่วนช่องอื่น (รวม qty ถ้าประเภทนั้นประกาศไว้) เรนเดอร์ตามลำดับใน spec
  const fields = itemFields(spec).filter(f => f.key !== 'truck');
  // ช่องรถโชว์เฉพาะประเภทที่รถบังคับ · ค่าใช้จ่ายทั่วไปไม่ต้องมีรถ ชื่อรายการพอ (ผู้ใช้สั่ง 25/11/2026)
  // ยกเว้น spec ตั้ง show (รถที่เกี่ยวข้อง ของค่าเดินทาง 8/12/2026)
  const truckField = itemTruckField(spec);
  const hasTruck = !!truckField;
  // ค่าทางด่วน/ค่าเดินทาง (spec ตั้ง show): ช่องรถอยู่ตามลำดับใน spec เหมือนฟอร์มเดิม (Bew 8/12/2026)
  // ประเภทอื่นรถขึ้นก่อนเสมอเหมือนเดิม
  const truckInline = truckField?.show === true;
  const ordered: Field[] = truckInline ? itemFields(spec).filter(f => f.key !== 'truck' || f === truckField) : fields;
  const total = claimTotal(rows);
  // แถวล่าสุดสำหรับ callback ที่มาช้า (ถามฟลีทจาก ATMS) — ไม่งั้นเขียนทับด้วยแถวเก่าที่ยังไม่มีรถ
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  function setCell(index: number, key: string, value: unknown) {
    onChange(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  }

  // เลือกรถแล้วถามฟลีท ณ วันทำรายการจาก ATMS (Mixer L/S · Trailer · Side curtain) เติมลงแถว + ประเภทรถ/คนขับที่ยังว่าง (ข้อ 10)
  // ตอบช้า/ไม่พบ = แถวยังใช้ได้ ฟลีทว่าง · ใช้แถวล่าสุดจาก rowsRef และเช็กว่ารถในแถวยังเป็นคันเดิมก่อนเขียน
  function lookupFleet(index: number, truck: { truck_code: string; truck_plate: string }, eventDate: unknown, dateChanged = false) {
    const date = String(eventDate ?? '') || null;
    fleetAt({ truck_code: truck.truck_code, truck_plate: truck.truck_plate, date })
      .then(info => {
        const latest = rowsRef.current;
        if (String(latest[index]?.truck_code ?? '') !== truck.truck_code) return;
        if ((String(latest[index]?.event_date ?? '') || null) !== date) return; // วันที่เปลี่ยนอีกระหว่างรอ ใช้ผลของรอบใหม่
        onChange(latest.map((r, i) => (i === index ? applyFleet(r, info, { dateChanged }) : r)));
      })
      .catch(() => { /* ไม่รู้ฟลีทก็เปิดใบได้ */ });
  }

  function hintFor(lineNo: number) {
    return dups.find(d => d.line_no === lineNo);
  }

  const truckCell = (row: Row, index: number) => (
    <td key="truck" className={`col-span-2 ${CELL}`}>
      <span className={MOBILE_LABEL}>รถ</span>
      <TruckPicker lineNo={index + 1} readOnly code={String(row.truck_code ?? '')}
        plate={String(row.truck_plate ?? '')} onPick={() => {}} />
      {!!row.fleet && <span className="ml-1.5 text-xs text-ink-500">{String(row.fleet)}</span>}
    </td>
  );

  if (readOnly) {
    return (
      <div className="sm:overflow-x-auto sm:rounded-xl sm:border sm:border-[#edf1f7]">
        <table className="block w-full text-sm sm:table">
          <thead className="hidden border-b border-[#edf1f7] bg-[#f7f9fc] sm:table-header-group">
            <tr>
              <th className={`${TH} w-10`}>#</th>
              {hasTruck && !truckInline && <th className={TH}>รถ</th>}
              {ordered.map(f => <th key={f.key} className={TH}>{f.key === 'truck' ? 'รถ' : f.label}</th>)}
              <th className={`${TH} text-right`}>รวม</th>
            </tr>
          </thead>
          <tbody className="block space-y-2 sm:table-row-group sm:space-y-0">
            {rows.map((row, index) => (
              <tr key={index}
                className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl border border-[#edf1f7] p-3 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-[#f3f6fa] sm:p-0 sm:last:border-b-0">
                <td className={`col-span-2 text-xs text-ink-500 sm:text-sm sm:text-ink-300 ${CELL}`}>
                  <span className="sm:hidden">รายการที่ </span>{index + 1}
                </td>
                {hasTruck && !truckInline && truckCell(row, index)}
                {ordered.map(f => {
                  if (f.key === 'truck') return truckCell(row, index);
                  const value = String(row[f.key] ?? '');
                  const numeric = f.type === 'money' || f.type === 'number';
                  return (
                    <td key={f.key} className={`${numeric ? 'col-span-1' : 'col-span-2'} ${CELL}`}>
                      <span className={MOBILE_LABEL}>{f.label}</span>
                      {f.type === 'tire_positions'
                        ? <TirePositionPicker value={value} qty={row.qty as number | string | null | undefined}
                            readOnly label={f.label} onChange={() => {}} />
                        : <span className={`text-ink-900 ${numeric ? 'tabular-nums' : ''}`}>{value || '-'}</span>}
                    </td>
                  );
                })}
                <td className={`col-span-2 flex items-center justify-between border-t border-[#f3f6fa] pt-2 tabular-nums text-ink-900 sm:border-0 sm:pt-2 sm:text-right ${CELL}`}>
                  <span className="text-xs text-ink-500 sm:hidden">รวม</span>
                  <span className="font-semibold sm:font-normal">{money(rowTotal(row))}</span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr className="block sm:table-row"><td colSpan={fields.length + 3} className="block py-8 text-center text-ink-500 sm:table-cell">
                ยังไม่มีรายการ
              </td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="block border-t border-[#edf1f7] sm:table-footer-group">
              <tr className="flex items-center justify-between px-1 pt-3 font-semibold text-ink-900 sm:table-row sm:p-0">
                <td colSpan={fields.length + (hasTruck ? 2 : 1)} className="text-ink-700 sm:table-cell sm:px-3 sm:py-2.5 sm:text-right">
                  รวม {rows.length} รายการ
                </td>
                <td className="tabular-nums sm:table-cell sm:px-3 sm:py-2.5 sm:text-right">{money(total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    );
  }

  function editor(f: Field, row: Row, index: number) {
    const value = String(row[f.key] ?? '');
    const numeric = f.type === 'money' || f.type === 'number';
    const label = `${f.label} แถวที่ ${index + 1}`;
    if (f.type === 'tire_positions') {
      return <TirePositionPicker value={value} qty={row.qty as number | string | null | undefined}
        label={label} onChange={next => setCell(index, f.key, next)} />;
    }
    if (f.key === 'driver_name') {
      return (
        <DriverPicker value={value} date={String(row.event_date ?? '') || null} lineNo={index + 1}
          onChange={text => onChange(rows.map((r, i) => (i === index ? { ...r, driver_name: text, driver_code: null } : r)))}
          onPick={driver => onChange(rows.map((r, i) => (i === index ? applyDriver(r, driver) : r)))} />
      );
    }
    if (f.type === 'select') {
      return (
        <PettySelect size="sm" value={value} onChange={v => setCell(index, f.key, v)} aria-label={label}
          options={(f.options ?? []).map(o => ({ value: o, label: o }))} />
      );
    }
    // วันที่ของแถวเปลี่ยน + มีรถแล้ว → ถามฟลีท/พจส.-พจร. ของวันใหม่ (เดิมถามแค่ตอนเลือกรถ ใส่วันทีหลังเลยไม่ได้สถานะ)
    const onInput = (next: string) => {
      setCell(index, f.key, next);
      const code = String(row.truck_code ?? '');
      if (f.key === 'event_date' && truckField && code && /^\d{4}-\d{2}-\d{2}$/.test(next)) {
        const latest = rowsRef.current.map((r, i) => (i === index ? { ...r, event_date: next } : r));
        rowsRef.current = latest;
        lookupFleet(index, { truck_code: code, truck_plate: String(row.truck_plate ?? '') }, next, true);
      }
    };
    if (f.type === 'date') {
      return <DateField value={value} onChange={onInput} aria-label={label} className="h-10 rounded-lg px-2.5 text-sm" />;
    }
    return (
      <input value={value} type="text"
        inputMode={numeric ? 'decimal' : undefined}
        onChange={e => onInput(e.target.value)} aria-label={label}
        placeholder={numeric ? '0' : undefined}
        className={`${CELL_INPUT} ${numeric ? 'text-right tabular-nums' : ''}`} />
    );
  }

  // ช่องรถของแถว + ทะเบียนหาง (หัวลาก) — ใช้ทั้งแบบรถขึ้นก่อน และแบบอยู่ตามลำดับ spec
  function truckEditor(row: Row, index: number, trailer: boolean) {
    if (!truckField) return null;
    return (
      <Fragment key="truck">
        <div className="col-span-2 min-w-0">
          <span className={CELL_LABEL}>{truckInline ? truckField.label : 'รถ'}{truckField.required && <Req />}</span>
          <TruckPicker lineNo={index + 1}
            code={String(row.truck_code ?? '')} plate={String(row.truck_plate ?? '')} fleet={row.fleet ? String(row.fleet) : null}
            onPick={truck => {
              onChange(rows.map((r, i) => i === index
                ? { ...r, truck_code: truck.truck_code, truck_plate: truck.truck_plate,
                    truck_type: truck.truck_type || r.truck_type, fleet: null }
                : r));
              lookupFleet(index, truck, row.event_date);
            }} />
        </div>
        {trailer && (
          <label className="col-span-2 block min-w-0 sm:col-span-1">
            <span className={CELL_LABEL}>ทะเบียนหาง</span>
            <input value={splitPlate(String(row.truck_plate ?? '')).tail ?? ''} autoComplete="off"
              onChange={e => setCell(index, 'truck_plate', withTail(String(row.truck_plate ?? ''), e.target.value))}
              placeholder="เช่น สบ.73-0280" aria-label={`ทะเบียนหาง แถวที่ ${index + 1}`}
              title="หางที่ลากอยู่จริง ถ้าไม่ตรงกับที่ระบบเติมให้ แก้ได้เลย"
              className={CELL_INPUT} />
          </label>
        )}
      </Fragment>
    );
  }

  return (
    <div>
      {rows.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 px-4 py-8 text-center text-sm text-ink-500">
          ยังไม่มีรายการ — กด &ldquo;เพิ่มแถว&rdquo;{onAddMany && <> หรือ &ldquo;{manyLabel}&rdquo;</>} ด้านล่าง
        </div>
      ) : (
        <ol className="space-y-3">
          {rows.map((row, index) => {
            const hint = hintFor(index + 1);
            // หัวลาก: หางใน master อาจไม่ใช่หางที่ลากอยู่จริง ให้แก้ทะเบียนหางเองได้ (ผู้ใช้สั่ง 2/12/2026)
            const trailer = !!truckField && !!row.truck_code && hasTrailer(String(row.truck_code), String(row.truck_plate ?? ''));
            return (
              <li key={index}
                className={`overflow-hidden rounded-xl border bg-white ${hint?.level === 'hard' ? 'border-rose-300' : 'border-gray-200'}`}>
                <div className="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 py-2 pl-3.5 pr-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                    <span className="grid size-6 place-items-center rounded-md bg-brand-600/10 text-xs font-bold tabular-nums text-brand-700">{index + 1}</span>
                    รายการที่ {index + 1}
                  </span>
                  <div className="flex items-center gap-2 sm:gap-3">
                    <span className="text-xs text-ink-500">รวม
                      <span className="ml-1.5 text-sm font-semibold tabular-nums text-ink-900">{money(rowTotal(row))}</span>
                      <span className="ml-1">บาท</span>
                    </span>
                    <button type="button" aria-label={`ลบแถวที่ ${index + 1}`} title="ลบรายการนี้"
                      onClick={() => onChange(rows.filter((_, i) => i !== index))}
                      className="inline-flex size-8 items-center justify-center rounded-md text-ink-300 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-4 p-4 sm:grid-cols-4 lg:grid-cols-6">
                  {truckField && !truckInline && truckEditor(row, index, trailer)}
                  {ordered.map(f => {
                    if (f.key === 'truck') return truckEditor(row, index, trailer);
                    // ประเภทรถ มีเฉพาะผู้ใช้ที่ไม่ใช่พนักงาน (spec when · 14/12/2026)
                    if (!fieldApplies(f, row)) return null;
                    const numeric = f.type === 'money' || f.type === 'number';
                    return (
                      <label key={f.key} className={`block min-w-0 ${isWide(f) ? 'col-span-2' : numeric ? 'col-span-1' : 'col-span-2 sm:col-span-1'}`}>
                        <span className={CELL_LABEL}>{f.label}{f.required && <Req />}</span>
                        {editor(f, row, index)}
                      </label>
                    );
                  })}
                </div>
                {hint && (
                  <p className={`border-t px-3.5 py-2 text-xs ${hint.level === 'hard' ? 'border-rose-100 text-rose-700' : 'border-[#edf1f7] text-ink-500'}`}>
                    {hint.message}{hint.form_id && <> (ใบ {hint.form_id})</>}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          {/* ค่าทางด่วน/ค่าเดินทาง: แถวใหม่ยกวันที่ รถ คนขับ จากแถวก่อน (8/12/2026) */}
          <Button onClick={() => onChange([...rows, nextItem(spec, rows[rows.length - 1]) as Row])} className="min-h-11 sm:min-h-10">
            <Plus className="h-4 w-4 text-ink-500" /> เพิ่มแถว
          </Button>
          {onAddMany && (
            <Button onClick={onAddMany} className="min-h-11 sm:min-h-10">
              {byTruck ? <Truck className="h-4 w-4 text-ink-500" /> : <ListPlus className="h-4 w-4 text-ink-500" />} {manyLabel}
            </Button>
          )}
        </div>
        {rows.length > 0 && (
          <div className="flex items-baseline justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2 sm:justify-end">
            <span className="text-xs text-ink-500">รวม {rows.length} รายการ</span>
            <span className="text-base font-semibold tabular-nums text-ink-900">{money(total)} <span className="text-xs font-normal text-ink-500">บาท</span></span>
          </div>
        )}
      </div>
    </div>
  );
}

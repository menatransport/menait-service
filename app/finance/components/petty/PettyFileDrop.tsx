'use client';

import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Req, Tag } from './ui';

/** ช่องที่เมาส์ชี้อยู่ตอนนี้ — Ctrl+V ลงช่องนี้ก่อน ถ้าไม่ได้ชี้ช่องไหนค่อยลงช่องที่โฟกัสอยู่ */
let hoveredZone: string | null = null;

/** รูปจากคลิปบอร์ดชื่อ image.png ทุกรูป → ตั้งชื่อใหม่ตามเวลา กันชื่อซ้ำในใบ */
function renamePasted(list: File[]): File[] {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return list.map((f, i) => {
    if (!/^image\.\w+$/i.test(f.name)) return f;
    const ext = f.name.split('.').pop();
    return new File([f], `paste-${stamp}${list.length > 1 ? `-${i + 1}` : ''}.${ext}`, { type: f.type, lastModified: f.lastModified });
  });
}

/**
 * ช่องแนบไฟล์หนึ่งหมวด (แบบที่ Bew อนุมัติ): กล่องเส้นประ ไอคอนเทา ชื่อหมวด + ป้าย "แนบแล้ว N / ต้องแนบ / ไม่บังคับ"
 * คลิก · ลากไฟล์มาวาง · ชี้เมาส์ที่กล่องแล้ว Ctrl+V (หรือโฟกัสกล่องด้วย Tab) · กฎขนาดไฟล์เหมือน FilePicker
 * (ไม่เกิน maxSizeMB ต่อไฟล์) · max = จำนวนไฟล์สูงสุดของหมวด
 */
export function PettyFileDrop({ label, required = false, max, note, files, onChange, disabled = false, maxSizeMB = 10, tag }: {
  label: string;
  /** ข้อความในป้ายขวา — ไม่ระบุ = แนบแล้ว N / ต้องแนบ / ไม่บังคับ */
  tag?: string;
  required?: boolean;
  max?: number;
  note?: string;
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  maxSizeMB?: number;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [warning, setWarning] = useState('');
  const [over, setOver] = useState(false);
  const [armed, setArmed] = useState(false);

  const pick = (list: FileList | File[] | null) => {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    const limit = maxSizeMB * 1024 * 1024;
    const tooBig = picked.filter(f => f.size > limit);
    const next = [...files, ...picked.filter(f => f.size <= limit)];
    const dropped = max ? next.length - max : 0;
    setWarning([
      tooBig.length ? `ไฟล์ใหญ่เกิน ${maxSizeMB}MB: ${tooBig.map(f => f.name).join(', ')}` : '',
      dropped > 0 ? `ช่องนี้แนบได้ไม่เกิน ${max} ไฟล์ ไม่ได้เพิ่ม ${dropped} ไฟล์` : '',
    ].filter(Boolean).join(' · '));
    onChange(max ? next.slice(0, max) : next);
  };

  // ผูกตัวฟัง paste ใหม่ทุก render ให้เห็น files/props ล่าสุด (ถูก ไม่มีงานหนัก)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (disabled) return;
      const focused = !!rootRef.current?.contains(document.activeElement);
      if (hoveredZone ? hoveredZone !== id : !focused) return;
      const pasted = Array.from(e.clipboardData?.files ?? []);
      if (!pasted.length) return; // ข้อความธรรมดา ปล่อยให้ช่องกรอกจัดการเอง
      e.preventDefault();
      pick(renamePasted(pasted));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });
  useEffect(() => () => { if (hoveredZone === id) hoveredZone = null; }, [id]);

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault(); setOver(false);
    if (!disabled) pick(e.dataTransfer.files);
  };

  const status = tag ?? (files.length > 0 ? `แนบแล้ว ${files.length}` : required ? 'ต้องแนบ' : 'ไม่บังคับ');
  const hint = [max ? `ไม่เกิน ${max} ไฟล์` : null, `${maxSizeMB}MB/ไฟล์`].filter(Boolean).join(' · ');

  return (
    <div ref={rootRef} className="min-w-0"
      onPointerEnter={() => { hoveredZone = id; setArmed(true); }}
      onPointerLeave={() => { if (hoveredZone === id) hoveredZone = null; setArmed(false); }}
      onFocus={() => setArmed(true)} onBlur={() => setArmed(hoveredZone === id)}>
      <label htmlFor={id}
        onDragOver={e => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={onDrop}
        className={`flex min-h-16 items-center gap-3 rounded-xl border-2 border-dashed px-3.5 py-3 transition-colors ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-brand-600/40 hover:bg-brand-50'} ${
          over ? 'border-brand-600 bg-brand-50' : 'border-gray-200 bg-gray-50'} focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/15`}>
        <Paperclip className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] text-ink-700">{label}{required && <Req />}</span>
          <span className="block truncate text-[11.5px] text-ink-500">
            {over ? 'ปล่อยเพื่อแนบไฟล์' : armed && !disabled ? 'คลิกเลือก · ลากมาวาง · หรือกด Ctrl+V วางรูป/ไฟล์' : note || hint}
          </span>
        </span>
        <Tag strong={files.length === 0 && required}>{status}</Tag>
        <input id={id} type="file" multiple className="sr-only" disabled={disabled}
          onChange={e => { pick(e.target.files); e.target.value = ''; }} />
      </label>
      {warning && <p className="mt-1.5 border-l-2 border-rose-600 pl-2 text-xs text-rose-700">{warning}</p>}
      {files.length > 0 && (
        <ul className="mt-2 space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-1.5 text-xs text-ink-700">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              {!disabled && (
                <button type="button" aria-label={`เอาไฟล์ ${f.name} ออก`} onClick={() => onChange(files.filter((_, j) => j !== i))}
                  className="inline-flex size-6 items-center justify-center rounded text-gray-400 hover:text-rose-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

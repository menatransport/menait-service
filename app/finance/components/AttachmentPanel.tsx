'use client';

import { useCallback, useEffect, useState } from 'react';
import { FileText, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { displayFileName } from '@/lib/finance/status';
import { FOLDER_LABELS } from '../labels';
import { confirmReview, showAlert, showConfirm, showSuccess, uploadFiles } from '../api';
import type { AttachmentFile, AttachmentFolder } from '../types';
import { FilePicker } from './FilePicker';

export function AttachmentPanel({ formId, folder, canUpload = false, canDelete = false, refreshKey = 0, onFilesChanged }: {
  formId: string; folder: AttachmentFolder; canUpload?: boolean; refreshKey?: number;
  /** แสดงปุ่มลบ (แนบผิด) — หลังบ้าน DELETE /api/uploads3 ตรวจสิทธิ์ซ้ำเสมอ */
  canDelete?: boolean;
  onFilesChanged?: () => void;
}) {
  const [files, setFiles] = useState<AttachmentFile[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/uploads3?form_id=${encodeURIComponent(formId)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`เกิดข้อผิดพลาด (${res.status})`);
      const data = await res.json().catch(() => ({ files: [] }));
      setFiles(((data.files ?? []) as AttachmentFile[]).filter(f => f.folder === folder));
      setLoadError(false);
    } catch {
      setFiles([]);
      setLoadError(true);
    }
  }, [formId, folder]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const upload = async () => {
    if (!(await confirmReview({
      title: 'ยืนยันแนบไฟล์?',
      rows: [['แนบใน', FOLDER_LABELS[folder]], ['ไฟล์', pending.map(f => f.name).join('\n')]],
      confirmButtonText: `แนบ ${pending.length} ไฟล์`,
    }))) return;
    setUploading(true);
    try {
      const failed = await uploadFiles(formId, pending, folder === 'request' ? undefined : folder);
      setPending([]);
      if (failed.length) showAlert({ icon: 'error', title: 'อัปโหลดไม่สำเร็จ', text: failed.join(', ') });
      else showAlert({ icon: 'success', title: `แนบไฟล์แล้ว ${pending.length} ไฟล์`, timer: 1400, showConfirmButton: false });
    } finally {
      setUploading(false);
    }
    load();
    onFilesChanged?.();
  };

  const remove = async (f: AttachmentFile) => {
    const ok = (await showConfirm({
      icon: 'warning', title: 'ลบไฟล์นี้?', text: `${displayFileName(f.fileName)} — ลบแล้วกู้คืนไม่ได้`,
      confirmButtonText: 'ลบไฟล์', cancelButtonText: 'ยกเลิก',
    })) as { isConfirmed?: boolean } | undefined;
    if (!ok?.isConfirmed) return;
    setDeleting(f.key);
    try {
      const res = await fetch('/api/uploads3', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ form_id: formId, key: f.key }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string };
        showAlert({ icon: 'error', title: 'ลบไม่สำเร็จ', text: data.error ?? '' });
      } else {
        showSuccess('ลบไฟล์แล้ว');
      }
    } finally {
      setDeleting(null);
    }
    load();
    onFilesChanged?.();
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-gray-600">{FOLDER_LABELS[folder]}</p>
      {loadError && <p className="text-xs text-rose-600">โหลดรายการไฟล์ไม่สำเร็จ</p>}
      {files.length === 0 ? (
        <p className="text-xs text-gray-400">ยังไม่มีไฟล์</p>
      ) : (
        <ul className="space-y-1">
          {files.map(f => (
            <li key={f.key} className="flex items-start gap-2">
              <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1.5 break-all text-sm text-brand-600 hover:underline">
                <FileText className="h-4 w-4 shrink-0" /> {displayFileName(f.fileName)}
              </a>
              {canDelete && (
                <button type="button" onClick={() => remove(f)} disabled={deleting !== null}
                  aria-label={`ลบ ${displayFileName(f.fileName)}`} title="ลบไฟล์"
                  className="shrink-0 rounded-md p-1 text-gray-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canUpload && (
        <div className="space-y-2">
          <FilePicker files={pending} onChange={setPending} disabled={uploading} />
          {pending.length > 0 && (
            <Button type="button" size="sm" disabled={uploading} onClick={upload} className="rounded-lg bg-linear-to-r from-brand-600 to-brand-500 hover:from-brand-700 hover:to-brand-600 text-white shadow-sm">
              {uploading ? 'กำลังอัปโหลด...' : `อัปโหลด ${pending.length} ไฟล์`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

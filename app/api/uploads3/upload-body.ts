import type { NextRequest } from 'next/server';
import type { UploadTarget } from './authorize';

/** JSON ของ presign/confirm: { form_id, folder?, round_id?, name, size, content_type? } */
export async function readUploadBody(req: NextRequest): Promise<(UploadTarget & { contentType: string }) | null> {
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b.form_id !== 'string' || typeof b.name !== 'string') return null;
  const size = Number(b.size ?? 0);
  if (!Number.isFinite(size) || size < 0) return null;
  return {
    formId: b.form_id,
    folder: typeof b.folder === 'string' ? b.folder.trim() : '',
    name: b.name,
    size,
    roundId: typeof b.round_id === 'string' || typeof b.round_id === 'number' ? String(b.round_id) : null,
    contentType: typeof b.content_type === 'string' && b.content_type ? b.content_type : 'application/octet-stream',
  };
}

/**
 * แนบไฟล์แบบอัปโหลดตรงเข้า Spaces: presign → PUT → confirm (ไฟล์ไม่วิ่งผ่าน Vercel จึงไม่ติด 4.5 MB)
 * คืน null = สำเร็จ, ไม่งั้นคืนเหตุผลเป็นภาษาคน
 */
export async function uploadDirect(opts: {
  formId: string; file: File; name?: string; folder?: string; roundId?: string | number;
}): Promise<string | null> {
  const contentType = opts.file.type || 'application/octet-stream';
  const meta = {
    form_id: opts.formId, folder: opts.folder ?? '', round_id: opts.roundId,
    name: opts.name ?? opts.file.name, size: opts.file.size, content_type: contentType,
  };
  try {
    const pre = await postJson('/api/uploads3/presign', meta);
    if (!pre.ok) return pre.error;
    const put = await fetch(String(pre.data.uploadUrl), { method: 'PUT', headers: { 'Content-Type': contentType }, body: opts.file });
    if (!put.ok) return 'อัปโหลดไม่สำเร็จ';
    const done = await postJson('/api/uploads3/confirm', meta);
    return done.ok ? null : done.error;
  } catch {
    return 'เชื่อมต่อไม่ได้';
  }
}

type Posted = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

async function postJson(url: string, body: unknown): Promise<Posted> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) return { ok: false, error: typeof data.error === 'string' ? data.error : 'อัปโหลดไม่สำเร็จ' };
  return { ok: true, data };
}

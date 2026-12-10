import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { denyUnlessAdvViewer, requireUser } from '@/lib/finance/server';
import { FORM_ID_PATTERN } from '@/lib/s3';

type LogRow = { action_by?: string; action_by_name?: string };

// "680043_กฤตบุญ ลายเงิน" — falls back to the bare id when the user can't be looked up.
const displayNames = async (ids: string[]): Promise<Map<string, string>> => {
    const entries = await Promise.all(ids.map(async (id) => {
        try {
            const res = await fetch(`${process.env.URL_API}/users/${encodeURIComponent(id)}`, { next: { revalidate: 3600 } });
            if (!res.ok) return [id, id] as const;
            const u = await res.json();
            const name = `${u?.firstname ?? ''} ${u?.lastname ?? ''}`.trim();
            return [id, name ? `${id}_${name}` : id] as const;
        } catch {
            return [id, id] as const;
        }
    }));
    return new Map(entries);
};

export async function GET(request: NextRequest) {
    const guard = await requireUser(request);
    if ('error' in guard) return guard.error;
    try {
        const { searchParams } = new URL(request.url);
        const path = searchParams.get('form_id');
        if (!path || !FORM_ID_PATTERN.test(path)) {
            return NextResponse.json({ error: 'หมายเลขเอกสารไม่ถูกต้อง' }, { status: 400 });
        }
        const denied = await denyUnlessAdvViewer(guard.user, path);
        if (denied) return denied;
        const res = await fetch(`${process.env.URL_API}/forms/${path}/logs`, {
            'method': 'GET',
        });
        const data = await res.json();
        if (!Array.isArray(data)) return NextResponse.json(data);
        const ids = [...new Set((data as LogRow[]).map(l => l.action_by).filter((v): v is string => !!v))];
        const names = await displayNames(ids);
        return NextResponse.json((data as LogRow[]).map(l => ({ ...l, action_by_name: l.action_by ? names.get(l.action_by) : undefined })));
    } catch (error) {
        return NextResponse.error();
    }
}
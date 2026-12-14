import { NextResponse, type NextRequest } from 'next/server';
import { requireSurveyUser } from '@/lib/survey-ai/auth';
import { isSurveyOpen } from '@/lib/survey-ai/validate';
import { saveConfig } from '@/lib/survey-ai/store';

// Open / close the survey and set the closing time — admins only.

export async function PATCH(request: NextRequest) {
    const guard = await requireSurveyUser(request);
    if ('error' in guard) return guard.error;
    if (guard.user.role !== 'a') return NextResponse.json({ error: 'ไม่มีสิทธิ์แก้การตั้งค่า' }, { status: 403 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body.is_open !== 'boolean') {
        return NextResponse.json({ error: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }
    let closesAt: string | null = null;
    if (body.closes_at !== null && body.closes_at !== undefined && body.closes_at !== '') {
        const t = Date.parse(String(body.closes_at));
        if (Number.isNaN(t)) return NextResponse.json({ error: 'วันปิดรับไม่ถูกต้อง' }, { status: 400 });
        closesAt = new Date(t).toISOString();
    }

    try {
        const config = await saveConfig(body.is_open, closesAt, guard.user.employee_id);
        return NextResponse.json({ open: isSurveyOpen(config), config });
    } catch (error) {
        console.error('PATCH /api/survey-ai/config error:', error);
        return NextResponse.json({ error: 'บันทึกไม่สำเร็จ กรุณาลองใหม่' }, { status: 500 });
    }
}

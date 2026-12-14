import { NextResponse, type NextRequest } from 'next/server';
import { requireSurveyUser } from '@/lib/survey-ai/auth';
import { isSurveyOpen, validateAnswer } from '@/lib/survey-ai/validate';
import { getAnswer, getConfig, saveAnswer } from '@/lib/survey-ai/store';

// The signed-in person's own answer. Who they are comes from the session cookie, never from the request.

export async function GET(request: NextRequest) {
    const guard = await requireSurveyUser(request);
    if ('error' in guard) return guard.error;
    try {
        const [config, answer] = await Promise.all([getConfig(), getAnswer(guard.user.employee_id)]);
        return NextResponse.json({ open: isSurveyOpen(config), closes_at: config?.closes_at ?? null, answer });
    } catch (error) {
        console.error('GET /api/survey-ai/mine error:', error);
        return NextResponse.json({ error: 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่' }, { status: 500 });
    }
}

export async function PUT(request: NextRequest) {
    const guard = await requireSurveyUser(request);
    if ('error' in guard) return guard.error;
    const { user } = guard;

    const body = await request.json().catch(() => null);
    const checked = validateAnswer(body);
    if (!checked.ok) return NextResponse.json({ error: checked.error, field: checked.field }, { status: 400 });

    try {
        if (!isSurveyOpen(await getConfig())) {
            return NextResponse.json({ error: 'แบบสำรวจปิดรับคำตอบแล้ว' }, { status: 403 });
        }
        const answer = await saveAnswer(
            {
                employee_id: user.employee_id,
                fullname: `${user.firstname ?? ''} ${user.lastname ?? ''}`.trim() || user.username || user.employee_id,
                department: user.department ?? '',
            },
            checked.value,
        );
        return NextResponse.json({ open: true, answer });
    } catch (error) {
        console.error('PUT /api/survey-ai/mine error:', error);
        return NextResponse.json({ error: 'บันทึกไม่สำเร็จ กรุณาลองใหม่' }, { status: 500 });
    }
}

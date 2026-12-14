import { NextResponse, type NextRequest } from 'next/server';
import { requireSurveyUser } from '@/lib/survey-ai/auth';
import { isSurveyOpen } from '@/lib/survey-ai/validate';
import { summarize } from '@/lib/survey-ai/summary';
import { isInTarget } from '@/lib/survey-ai/target';
import { getConfig, listActivePeople, listAnswers } from '@/lib/survey-ai/store';

// Everyone's answers — admins only (role 'a' in the session cookie).

export async function GET(request: NextRequest) {
    const guard = await requireSurveyUser(request);
    if ('error' in guard) return guard.error;
    if (guard.user.role !== 'a') return NextResponse.json({ error: 'ไม่มีสิทธิ์ดูผลสำรวจ' }, { status: 403 });

    try {
        const [config, answers, people] = await Promise.all([getConfig(), listAnswers(), listActivePeople()]);
        const targetIds = new Set(people.filter(isInTarget).map(p => p.employee_id));
        return NextResponse.json({
            open: isSurveyOpen(config),
            config,
            summary: summarize(people, answers),
            answers: answers.map(a => ({ ...a, in_target: targetIds.has(a.employee_id) })),
        });
    } catch (error) {
        console.error('GET /api/survey-ai/results error:', error);
        return NextResponse.json({ error: 'โหลดผลสำรวจไม่สำเร็จ กรุณาลองใหม่' }, { status: 500 });
    }
}

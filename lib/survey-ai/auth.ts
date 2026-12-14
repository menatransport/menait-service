import { NextResponse, type NextRequest } from 'next/server';
import { verifyToken, COOKIE_NAME } from '@/lib/jwt';
import type { UserInfo } from '@/app/context/SessionContext';

/**
 * Who is calling, read from the session cookie. Same check as requireUser in lib/finance/server,
 * kept here so the survey routes do not pull in the finance module (and its S3 client).
 */
export async function requireSurveyUser(req: NextRequest): Promise<{ user: UserInfo } | { error: NextResponse }> {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    const user = token ? await verifyToken(token) : null;
    if (!user?.employee_id) {
        return { error: NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 }) };
    }
    return { user };
}

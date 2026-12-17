import { query } from '@/lib/db';
import type { SurveyAnswer } from './questions';
import type { AnswerRow } from './summary';
import type { Person } from './target';

/**
 * Database and backend access for the AI usage survey. Server only.
 * Tables: survey_ai_usage, survey_ai_config (docs/projects/ai-usage-survey/migration.sql).
 * Every statement is fixed text with bound parameters.
 */

export interface SurveyConfig {
    is_open: boolean;
    closes_at: string | null;
    updated_by: string | null;
    updated_at: string | null;
}

// Retired columns stay in the table but are no longer read or written:
// payment (old free / paid), data_types + data_other (old "data you put in"), awareness (dropped question)
const ANSWER_COLUMNS = `employee_id, fullname, department, uses_ai, wants_ai, tools, tools_other, purposes, purposes_other,
    frequency, monthly_cost, sensitive_picks, used_data, created_at, updated_at`;

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- a pg row / backend user

const toAnswerRow = (r: Row): AnswerRow => ({
    employee_id: r.employee_id,
    fullname: r.fullname,
    department: r.department,
    uses_ai: r.uses_ai,
    wants_ai: r.wants_ai ?? null,
    tools: r.tools ?? [],
    tools_other: r.tools_other,
    purposes: r.purposes ?? [],
    purposes_other: r.purposes_other,
    frequency: r.frequency,
    monthly_cost: r.monthly_cost ?? null,
    sensitive_picks: r.sensitive_picks ?? [],
    used_data: r.used_data ?? [],
    updated_at: iso(r.updated_at),
});

export async function getConfig(): Promise<SurveyConfig | null> {
    const res = await query('SELECT is_open, closes_at, updated_by, updated_at FROM survey_ai_config WHERE id = 1');
    const r = res.rows[0];
    return r ? { is_open: r.is_open, closes_at: iso(r.closes_at), updated_by: r.updated_by, updated_at: iso(r.updated_at) } : null;
}

export async function saveConfig(isOpen: boolean, closesAt: string | null, updatedBy: string): Promise<SurveyConfig> {
    const res = await query(
        `INSERT INTO survey_ai_config (id, is_open, closes_at, updated_by, updated_at)
         VALUES (1, $1, $2, $3, now())
         ON CONFLICT (id) DO UPDATE SET is_open = $1, closes_at = $2, updated_by = $3, updated_at = now()
         RETURNING is_open, closes_at, updated_by, updated_at`,
        [isOpen, closesAt, updatedBy],
    );
    const r = res.rows[0];
    return { is_open: r.is_open, closes_at: iso(r.closes_at), updated_by: r.updated_by, updated_at: iso(r.updated_at) };
}

export async function getAnswer(employeeId: string): Promise<AnswerRow | null> {
    const res = await query(`SELECT ${ANSWER_COLUMNS} FROM survey_ai_usage WHERE employee_id = $1`, [employeeId]);
    return res.rows[0] ? toAnswerRow(res.rows[0]) : null;
}

/** One row per person — answering again replaces the earlier answer. */
export async function saveAnswer(
    who: { employee_id: string; fullname: string; department: string },
    a: SurveyAnswer,
): Promise<AnswerRow> {
    const res = await query(
        `INSERT INTO survey_ai_usage
            (employee_id, fullname, department, uses_ai, wants_ai, tools, tools_other, purposes, purposes_other,
             frequency, monthly_cost, sensitive_picks, used_data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (employee_id) DO UPDATE SET
            fullname = $2, department = $3, uses_ai = $4, wants_ai = $5, tools = $6, tools_other = $7, purposes = $8,
            purposes_other = $9, frequency = $10, monthly_cost = $11, sensitive_picks = $12, used_data = $13, updated_at = now()
         RETURNING ${ANSWER_COLUMNS}`,
        [who.employee_id, who.fullname, who.department, a.uses_ai, a.wants_ai, a.tools, a.tools_other, a.purposes,
            a.purposes_other, a.frequency, a.monthly_cost, a.sensitive_picks, a.used_data],
    );
    return toAnswerRow(res.rows[0]);
}

export async function listAnswers(): Promise<AnswerRow[]> {
    const res = await query(`SELECT ${ANSWER_COLUMNS} FROM survey_ai_usage ORDER BY department, fullname`);
    return res.rows.map(toAnswerRow);
}

/** Active employees from the ncacdb backend — the same list the organization page shows. */
export async function listActivePeople(): Promise<Person[]> {
    const res = await fetch(`${process.env.URL_API}/users`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`users list failed: HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('users list is not an array');
    return data
        .filter((u: Row) => String(u?.employee_status ?? '').toLowerCase() === 'active' && u?.employee_id)
        .map((u: Row) => ({
            employee_id: String(u.employee_id),
            fullname: `${u.firstname ?? ''} ${u.lastname ?? ''}`.trim(),
            department: String(u.department ?? ''),
            position: String(u.position ?? ''),
            email: u.email ? String(u.email) : null,
        }));
}

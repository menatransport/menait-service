import { describe, expect, test } from 'bun:test';
import { isSurveyOpen, validateAnswer } from './validate';
import { EMPTY_ANSWER } from './questions';

const full = {
    uses_ai: true,
    tools: ['chatgpt', 'gemini'],
    purposes: ['writing', 'translate'],
    frequency: 'weekly',
    monthly_cost: 'lt500',
    sensitive_picks: ['password', 'cost'],
    used_data: ['formula', 'cost'],
};

const notUsing = { uses_ai: false, wants_ai: 'yes', sensitive_picks: ['cost', 'formula'] };

const errorOf = (input: unknown) => {
    const r = validateAnswer(input);
    return r.ok ? null : r.field;
};

describe('validateAnswer', () => {
    test('a complete answer is kept, lists follow the question order', () => {
        const r = validateAnswer(full);
        expect(r).toEqual({
            ok: true,
            value: {
                uses_ai: true,
                wants_ai: null,
                tools: ['chatgpt', 'gemini'],
                tools_other: null,
                purposes: ['writing', 'translate'],
                purposes_other: null,
                frequency: 'weekly',
                monthly_cost: 'lt500',
                sensitive_picks: ['cost', 'password'],
                used_data: ['cost', 'formula'],
            },
        });
    });

    test('"ไม่ใช้" keeps only "อยากใช้ไหม" and the knowledge check; usage answers sent along are dropped', () => {
        const r = validateAnswer({ ...full, ...notUsing, tools_other: 'x' });
        expect(r).toEqual({ ok: true, value: { ...EMPTY_ANSWER, wants_ai: 'yes', sensitive_picks: ['cost', 'formula'] } });
    });

    test('"ไม่ใช้" still has to say whether they want to, and answer the knowledge check', () => {
        expect(errorOf({ uses_ai: false })).toBe('wants_ai');
        expect(errorOf({ ...notUsing, wants_ai: 'maybe' })).toBe('wants_ai');
        expect(errorOf({ ...notUsing, sensitive_picks: undefined })).toBe('sensitive_picks');
        expect(errorOf({ ...notUsing, sensitive_picks: [] })).toBe('sensitive_picks');
    });

    test('"อยากใช้ไหม" is not stored for someone who uses AI', () => {
        const r = validateAnswer({ ...full, wants_ai: 'no' });
        expect(r.ok && r.value.wants_ai).toBeNull();
    });

    test('question 1 must be answered with true/false', () => {
        for (const v of [undefined, null, 'ใช้', 1, {}]) expect(errorOf({ ...full, uses_ai: v })).toBe('uses_ai');
        for (const v of [null, undefined, 'x', 3, []]) expect(errorOf(v)).toBe('uses_ai');
    });

    test('unknown choices are refused, never stored', () => {
        expect(errorOf({ ...full, tools: ['chatgpt', 'skynet'] })).toBe('tools');
        expect(errorOf({ ...full, purposes: ['hack'] })).toBe('purposes');
        expect(errorOf({ ...full, frequency: 'hourly' })).toBe('frequency');
        expect(errorOf({ ...full, monthly_cost: '999' })).toBe('monthly_cost');
        expect(errorOf({ ...full, sensitive_picks: ['cost', 'everything'] })).toBe('sensitive_picks');
        expect(errorOf({ ...full, tools: 'chatgpt' })).toBe('tools');
        expect(errorOf({ ...full, tools: [1, 2] })).toBe('tools');
    });

    test('the usage questions and the knowledge check are required once question 1 is "ใช้"', () => {
        expect(errorOf({ ...full, tools: [] })).toBe('tools');
        expect(errorOf({ ...full, purposes: [] })).toBe('purposes');
        expect(errorOf({ ...full, frequency: null })).toBe('frequency');
        expect(errorOf({ ...full, monthly_cost: undefined })).toBe('monthly_cost');
        expect(errorOf({ ...full, sensitive_picks: [] })).toBe('sensitive_picks');
    });

    test('"อื่น ๆ" needs its text; the text is trimmed, squeezed and capped at 200', () => {
        expect(errorOf({ ...full, tools: ['other'] })).toBe('tools_other');
        expect(errorOf({ ...full, tools: ['other'], tools_other: '   ' })).toBe('tools_other');
        expect(errorOf({ ...full, purposes: ['other'] })).toBe('purposes_other');

        const r = validateAnswer({ ...full, tools: ['other', 'claude'], tools_other: `  Perplexity \n  Pro ${'x'.repeat(300)}` });
        expect(r.ok).toBe(true);
        if (r.ok) {
            expect(r.value.tools).toEqual(['claude', 'other']);
            expect(r.value.tools_other?.startsWith('Perplexity Pro x')).toBe(true);
            expect(r.value.tools_other?.length).toBe(200);
        }
    });

    test('text sent without ticking "อื่น ๆ" is not stored', () => {
        const r = validateAnswer({ ...full, tools_other: 'Perplexity', purposes_other: 'x' });
        expect(r.ok && r.value.tools_other).toBeNull();
        expect(r.ok && r.value.purposes_other).toBeNull();
    });

    test('duplicates collapse', () => {
        const r = validateAnswer({ ...full, tools: ['gemini', 'gemini', 'chatgpt'] });
        expect(r.ok && r.value.tools).toEqual(['chatgpt', 'gemini']);
    });

    test('Q7 "what data have you used with AI" is required for AI users', () => {
        expect(errorOf({ ...full, used_data: [] })).toBe('used_data');
        expect(errorOf({ ...full, used_data: undefined })).toBe('used_data');
        expect(errorOf({ ...full, used_data: ['cost', 'stolen'] })).toBe('used_data');
    });

    test('Q7 "ไม่เคยใช้ข้อมูลเหล่านี้" stands alone', () => {
        expect(errorOf({ ...full, used_data: ['none', 'cost'] })).toBe('used_data');
        const r = validateAnswer({ ...full, used_data: ['none'] });
        expect(r.ok && r.value.used_data).toEqual(['none']);
    });

    test('Q7 is not stored for someone who does not use AI', () => {
        const r = validateAnswer({ ...notUsing, used_data: ['cost'] });
        expect(r.ok && r.value.used_data).toEqual([]);
    });

    test('knowledge check picks follow the question order', () => {
        const r = validateAnswer({ ...full, sensitive_picks: ['password', 'employee', 'cost'] });
        expect(r.ok && r.value.sensitive_picks).toEqual(['cost', 'employee', 'password']);
    });

    test('who the caller claims to be is ignored — no identity fields come back', () => {
        const r = validateAnswer({ ...full, employee_id: '999999', role: 'a', fullname: 'x' });
        expect(r.ok && Object.keys(r.value).sort()).toEqual(Object.keys(EMPTY_ANSWER).sort());
    });
});

describe('isSurveyOpen', () => {
    const now = new Date('2026-12-20T05:00:00Z');
    test('no config row yet = open', () => expect(isSurveyOpen(null, now)).toBe(true));
    test('switched off = closed', () => expect(isSurveyOpen({ is_open: false, closes_at: null }, now)).toBe(false));
    test('open with no closing time', () => expect(isSurveyOpen({ is_open: true, closes_at: null }, now)).toBe(true));
    test('closing time in the future / past', () => {
        expect(isSurveyOpen({ is_open: true, closes_at: '2026-12-21T00:00:00Z' }, now)).toBe(true);
        expect(isSurveyOpen({ is_open: true, closes_at: '2026-12-20T05:00:00Z' }, now)).toBe(false);
        expect(isSurveyOpen({ is_open: true, closes_at: new Date('2026-12-19T00:00:00Z') }, now)).toBe(false);
    });
});

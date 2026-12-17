import { describe, expect, test } from 'bun:test';
import { summarize, type AnswerRow } from './summary';
import { isInTarget, type Person } from './target';
import { EMPTY_ANSWER, labelOf, labelsOf, TOOLS, FREQUENCIES, knowledgeLevel, knowledgeScore } from './questions';

const person = (employee_id: string, department: string, position = 'Officer'): Person =>
    ({ employee_id, fullname: `คน ${employee_id}`, department, position, email: `${employee_id}@x.test` });

const people: Person[] = [
    person('1', 'แผนกบัญชี'),
    person('2', 'แผนกบัญชี'),
    person('3', 'แผนกบัญชี'),
    person('4', 'แผนกสโตร์'),
    person('5', 'ผู้บริหาร', 'CEO'),
    person('6', 'แผนกวิศวกรรมและซ่อมบำรุง', 'Mechanic'),
    person('7', 'แผนกวิศวกรรมและซ่อมบำรุง', 'Maintenance Officer'),
];

const answer = (employee_id: string, over: Partial<AnswerRow> = {}): AnswerRow => ({
    ...EMPTY_ANSWER, employee_id, fullname: `คน ${employee_id}`, department: 'x', ...over,
});

const using = (employee_id: string, over: Partial<AnswerRow> = {}) => answer(employee_id, {
    uses_ai: true, tools: ['chatgpt'], purposes: ['writing'], frequency: 'daily', monthly_cost: 'free', sensitive_picks: ['public_news', 'formula'], used_data: ['none'], ...over,
});

const count = (list: { key: string; count: number }[], key: string) => list.find(c => c.key === key)?.count;

describe('isInTarget', () => {
    test('executives and mechanics are outside the target; everyone else is in', () => {
        expect(people.filter(isInTarget).map(p => p.employee_id)).toEqual(['1', '2', '3', '4', '7']);
    });
    test('spacing and letter case do not matter', () => {
        expect(isInTarget({ department: ' ผู้บริหาร ', position: 'x' })).toBe(false);
        expect(isInTarget({ department: 'x', position: '  MECHANIC' })).toBe(false);
        expect(isInTarget({ department: 'x', position: 'Mechanic Supervisor' })).toBe(true);
    });
});

describe('summarize', () => {
    const answers = [
        using('1', { tools: ['chatgpt', 'gemini'], purposes: ['writing', 'data'], frequency: 'weekly', sensitive_picks: ['formula'], used_data: ['cost', 'formula'] }),
        answer('2', { wants_ai: 'yes', sensitive_picks: ['cost', 'employee', 'contract', 'password'] }), // ไม่ใช้
        using('4', { monthly_cost: '500_1000' }),
        using('5', { tools: ['claude'] }),              // executive: counted in totals, not in target
        using('99', { tools: ['copilot'] }),            // no longer an active employee
    ];
    const s = summarize(people, answers);

    test('target and who is still pending', () => {
        expect(s.target_total).toBe(5);
        expect(s.target_answered).toBe(3);
        expect(s.pending.map(p => p.employee_id)).toEqual(['3', '7']);
    });

    test('answers outside the target are kept and flagged', () => {
        expect(s.answers_total).toBe(5);
        expect(s.outside_target).toBe(2);
    });

    test('question 1 split', () => {
        expect(s.uses_ai).toBe(4);
        expect(s.not_uses_ai).toBe(1);
    });

    test('multi-select questions count people, one person can be in several bars', () => {
        expect(count(s.tools, 'chatgpt')).toBe(2);
        expect(count(s.tools, 'gemini')).toBe(1);
        expect(count(s.tools, 'claude')).toBe(1);
        expect(count(s.tools, 'copilot')).toBe(1);
        expect(count(s.tools, 'other')).toBe(0);
        expect(count(s.purposes, 'writing')).toBe(4);
        expect(count(s.purposes, 'data')).toBe(1);
    });

    test('single-select questions add up to the people who use AI', () => {
        expect(count(s.frequency, 'daily')).toBe(3);
        expect(count(s.frequency, 'weekly')).toBe(1);
        expect(s.frequency.reduce((n, c) => n + c.count, 0)).toBe(s.uses_ai);
        expect(count(s.monthly_cost, 'free')).toBe(3);
        expect(count(s.monthly_cost, '500_1000')).toBe(1);
        expect(s.monthly_cost.reduce((n, c) => n + c.count, 0)).toBe(s.uses_ai);
    });

    test('"อยากใช้ไหม" counts only people who do not use AI', () => {
        expect(count(s.wants_ai, 'yes')).toBe(1);
        expect(s.wants_ai.reduce((n, c) => n + c.count, 0)).toBe(s.not_uses_ai);
    });

    test('knowledge check counts everyone who answered and sorts them into three bands', () => {
        // 1: one safe item only = 5/6 → mid · 2: the four sensitive ones = 0/6 → risk
        // 4, 5, 99: exactly the two safe ones = 6/6 → good
        expect(count(s.sensitive_picks, 'formula')).toBe(4);
        expect(count(s.sensitive_picks, 'public_news')).toBe(3);
        expect(count(s.sensitive_picks, 'cost')).toBe(1);
        expect(count(s.knowledge_levels, 'good')).toBe(3);
        expect(count(s.knowledge_levels, 'mid')).toBe(1);
        expect(count(s.knowledge_levels, 'risk')).toBe(1);
        expect(s.knowledge_levels.reduce((n, c) => n + c.count, 0)).toBe(s.answers_total);
    });

    test('Q7 counts AI users only; one sensitive tick marks the person', () => {
        // users 1, 4, 5, 99 — only 1 ticked a sensitive item (cost)
        expect(s.used_data_answered).toBe(4);
        expect(s.used_sensitive).toBe(1);
        expect(count(s.used_data, 'cost')).toBe(1);
        expect(count(s.used_data, 'none')).toBe(3);
        const old = summarize(people, [answer('1', { uses_ai: true, used_data: [] })]);
        expect(old.used_data_answered).toBe(0);
    });

    test('an answer saved before the knowledge check existed is in no band', () => {
        const old = summarize(people, [answer('1', { uses_ai: true, sensitive_picks: [] })]);
        expect(old.knowledge_levels.reduce((n, c) => n + c.count, 0)).toBe(0);
    });

    test('every choice is listed even with zero answers, in question order', () => {
        expect(s.tools.map(c => c.key)).toEqual(TOOLS.map(c => c.key));
        expect(s.frequency.map(c => c.key)).toEqual(FREQUENCIES.map(c => c.key));
    });

    test('departments cover target people only, largest first', () => {
        expect(s.departments).toEqual([
            { department: 'แผนกบัญชี', total: 3, answered: 2, pending: 1 },
            { department: 'แผนกวิศวกรรมและซ่อมบำรุง', total: 1, answered: 0, pending: 1 },
            { department: 'แผนกสโตร์', total: 1, answered: 1, pending: 0 },
        ]);
        expect(s.departments.reduce((n, d) => n + d.total, 0)).toBe(s.target_total);
        expect(s.departments.reduce((n, d) => n + d.pending, 0)).toBe(s.pending.length);
    });

    test('nobody has answered yet', () => {
        const empty = summarize(people, []);
        expect(empty.target_answered).toBe(0);
        expect(empty.pending).toHaveLength(5);
        expect(empty.uses_ai).toBe(0);
        expect(count(empty.tools, 'chatgpt')).toBe(0);
    });
});

describe('labels', () => {
    test('labelOf', () => {
        expect(labelOf(FREQUENCIES, 'weekly')).toBe('สัปดาห์ละ 2-3 ครั้ง');
        expect(labelOf(FREQUENCIES, null)).toBe('');
        expect(labelOf(FREQUENCIES, 'nope')).toBe('');
    });
    test('labelsOf joins in question order and spells out "อื่น ๆ"', () => {
        expect(labelsOf(TOOLS, ['other', 'chatgpt'], 'Perplexity')).toBe('ChatGPT, อื่น ๆ: Perplexity');
        expect(labelsOf(TOOLS, ['gemini'], null)).toBe('Gemini');
        expect(labelsOf(TOOLS, [], null)).toBe('');
    });
});

describe('knowledge score', () => {
    test('one point per right call out of six: tick what is fine for AI, leave what is sensitive', () => {
        expect(knowledgeScore(['public_news', 'formula'])).toBe(6);
        expect(knowledgeScore(['public_news', 'formula', 'cost'])).toBe(5);
        expect(knowledgeScore(['cost', 'employee', 'contract', 'password', 'formula', 'public_news'])).toBe(2);
        expect(knowledgeScore(['cost', 'employee', 'contract', 'password'])).toBe(0);
    });
    test('bands: 6 good, 4–5 mid, 0–3 risk, nothing ticked = not answered', () => {
        expect(knowledgeLevel(['public_news', 'formula'])).toBe('good');
        expect(knowledgeLevel(['formula'])).toBe('mid');                      // 5/6
        expect(knowledgeLevel(['public_news', 'formula', 'cost', 'employee'])).toBe('mid'); // 4/6
        expect(knowledgeLevel(['public_news', 'cost', 'employee'])).toBe('risk');           // 3/6
        expect(knowledgeLevel(['cost', 'employee', 'contract', 'password', 'formula', 'public_news'])).toBe('risk');
        expect(knowledgeLevel([])).toBeNull();
        expect(knowledgeLevel(null)).toBeNull();
    });
});

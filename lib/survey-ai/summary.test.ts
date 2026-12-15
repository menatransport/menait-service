import { describe, expect, test } from 'bun:test';
import { summarize, type AnswerRow } from './summary';
import { isInTarget, type Person } from './target';
import { EMPTY_ANSWER, labelOf, labelsOf, TOOLS, FREQUENCIES } from './questions';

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
    uses_ai: true, tools: ['chatgpt'], purposes: ['writing'], frequency: 'daily', monthly_cost: 'free', data_types: ['none'], awareness: 'know', ...over,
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
        using('1', { tools: ['chatgpt', 'gemini'], purposes: ['writing', 'data'], frequency: 'weekly', data_types: ['customer', 'pricing'] }),
        answer('2', { wants_ai: 'yes', awareness: 'new' }), // ไม่ใช้
        using('4', { monthly_cost: '500_1000', awareness: 'heard' }),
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
        expect(count(s.data_types, 'none')).toBe(3);
        expect(count(s.data_types, 'customer')).toBe(1);
        expect(count(s.data_types, 'pricing')).toBe(1);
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

    test('awareness counts everyone who answered', () => {
        expect(count(s.awareness, 'know')).toBe(3);
        expect(count(s.awareness, 'heard')).toBe(1);
        expect(count(s.awareness, 'new')).toBe(1);
        expect(s.awareness.reduce((n, c) => n + c.count, 0)).toBe(s.answers_total);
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

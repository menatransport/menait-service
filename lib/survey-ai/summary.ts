import {
    FREQUENCIES, KNOWLEDGE_LEVELS, MONTHLY_COSTS, PURPOSES, SENSITIVE_CHOICES, TOOLS, USED_DATA_CHOICES, WANTS, knowledgeLevel, usedSensitive, type Choice, type SurveyAnswer,
} from './questions';
import { isInTarget, type Person } from './target';

/** A stored answer with who gave it (name and department as copied when they answered) */
export interface AnswerRow extends SurveyAnswer {
    employee_id: string;
    fullname: string;
    department: string;
    updated_at?: string | null;
}

export interface ChoiceCount {
    key: string;
    label: string;
    count: number;
}

export interface DepartmentCount {
    department: string;
    total: number;
    answered: number;
    pending: number;
}

export interface SurveySummary {
    /** People the survey is aimed at */
    target_total: number;
    /** …of whom this many have answered */
    target_answered: number;
    /** Aimed at, not answered yet — the list DX chases */
    pending: Person[];
    /** Every answer received, including people outside the target */
    answers_total: number;
    /** Answers from people outside the target (executives, mechanics, people no longer active) */
    outside_target: number;
    uses_ai: number;
    not_uses_ai: number;
    /** Counts are people among those who answered "ไม่ใช้" */
    wants_ai: ChoiceCount[];
    /** Counts are people among those who answered "ใช้" */
    tools: ChoiceCount[];
    purposes: ChoiceCount[];
    frequency: ChoiceCount[];
    monthly_cost: ChoiceCount[];
    /** Q6, asked of everyone: how many ticked each item, and how many fall in each score band */
    sensitive_picks: ChoiceCount[];
    knowledge_levels: ChoiceCount[];
    /** Q7, people who use AI: what they actually used, and how many used at least one sensitive item */
    used_data: ChoiceCount[];
    used_data_answered: number;
    used_sensitive: number;
    /** Target people only, largest department first */
    departments: DepartmentCount[];
}

const countMany = (choices: Choice[], rows: AnswerRow[], pick: (r: AnswerRow) => string[]): ChoiceCount[] =>
    choices.map(c => ({ ...c, count: rows.filter(r => pick(r).includes(c.key)).length }));

const countOne = (choices: Choice[], rows: AnswerRow[], pick: (r: AnswerRow) => string | null): ChoiceCount[] =>
    choices.map(c => ({ ...c, count: rows.filter(r => pick(r) === c.key).length }));

/**
 * @param people every active employee (the target rule is applied here)
 * @param answers every stored answer
 */
export function summarize(people: Person[], answers: AnswerRow[]): SurveySummary {
    const target = people.filter(isInTarget);
    const targetIds = new Set(target.map(p => p.employee_id));
    const answeredIds = new Set(answers.map(a => a.employee_id));
    const pending = target.filter(p => !answeredIds.has(p.employee_id));
    const users = answers.filter(a => a.uses_ai);
    const nonUsers = answers.filter(a => !a.uses_ai);

    const byDept = new Map<string, DepartmentCount>();
    for (const p of target) {
        const name = p.department || 'ไม่ระบุแผนก';
        const row = byDept.get(name) ?? { department: name, total: 0, answered: 0, pending: 0 };
        row.total += 1;
        if (answeredIds.has(p.employee_id)) row.answered += 1;
        else row.pending += 1;
        byDept.set(name, row);
    }

    return {
        target_total: target.length,
        target_answered: target.length - pending.length,
        pending,
        answers_total: answers.length,
        outside_target: answers.filter(a => !targetIds.has(a.employee_id)).length,
        uses_ai: users.length,
        not_uses_ai: nonUsers.length,
        wants_ai: countOne(WANTS, nonUsers, r => r.wants_ai),
        tools: countMany(TOOLS, users, r => r.tools),
        purposes: countMany(PURPOSES, users, r => r.purposes),
        frequency: countOne(FREQUENCIES, users, r => r.frequency),
        monthly_cost: countOne(MONTHLY_COSTS, users, r => r.monthly_cost),
        sensitive_picks: countMany(SENSITIVE_CHOICES, answers, r => r.sensitive_picks),
        knowledge_levels: countOne(KNOWLEDGE_LEVELS, answers, r => knowledgeLevel(r.sensitive_picks)),
        used_data: countMany(USED_DATA_CHOICES, users, r => r.used_data),
        used_data_answered: users.filter(r => r.used_data.length).length,
        used_sensitive: users.filter(r => usedSensitive(r.used_data)).length,
        departments: [...byDept.values()].sort((a, b) => b.total - a.total || a.department.localeCompare(b.department, 'th')),
    };
}

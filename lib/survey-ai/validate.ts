import {
    EMPTY_ANSWER, FREQUENCIES, MONTHLY_COSTS, OTHER, OTHER_MAX_LENGTH, PURPOSES, SENSITIVE_CHOICES, TOOLS, USED_DATA_CHOICES, USED_NONE, WANTS,
    type Choice, type SurveyAnswer,
} from './questions';

export type AnswerField = keyof SurveyAnswer;

export type ValidationResult =
    | { ok: true; value: SurveyAnswer }
    | { ok: false; error: string; field: AnswerField };

const fail = (field: AnswerField, error: string): ValidationResult => ({ ok: false, error, field });

const keysOf = (choices: Choice[]) => choices.map(c => c.key);

/** A list of known keys, in the order the question lists them, no repeats. null = something else was sent. */
function pickMany(raw: unknown, choices: Choice[]): string[] | null {
    if (!Array.isArray(raw)) return null;
    const allowed = keysOf(choices);
    if (!raw.every(v => typeof v === 'string' && allowed.includes(v))) return null;
    return allowed.filter(k => raw.includes(k));
}

function pickOne(raw: unknown, choices: Choice[]): string | null {
    return typeof raw === 'string' && keysOf(choices).includes(raw) ? raw : null;
}

/** Q6 knowledge check: at least one tick, known keys only */
function pickSensitive(raw: unknown): { value: string[] } | { error: ValidationResult } {
    const picks = pickMany(raw, SENSITIVE_CHOICES);
    if (!picks) return { error: fail('sensitive_picks', 'ตัวเลือกข้อมูลที่ใช้กับ AI ไม่ถูกต้อง') };
    if (!picks.length) return { error: fail('sensitive_picks', 'กรุณาเลือกข้อมูลที่ใช้กับ AI ได้อย่างน้อยหนึ่งข้อ') };
    return { value: picks };
}

function cleanText(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw.replace(/\s+/g, ' ').trim().slice(0, OTHER_MAX_LENGTH);
}

/**
 * Checks what the form sent and returns the row to store.
 * Never trusts who the caller says they are — the route takes employee_id from the session.
 */
export function validateAnswer(input: unknown): ValidationResult {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return fail('uses_ai', 'ข้อมูลไม่ถูกต้อง');
    }
    const body = input as Record<string, unknown>;

    if (typeof body.uses_ai !== 'boolean') return fail('uses_ai', 'กรุณาตอบก่อนว่าใช้ AI ในการทำงานไหม');

    // "ไม่ใช้" skips the usage questions — whatever was sent for them is dropped
    if (!body.uses_ai) {
        const wantsAi = pickOne(body.wants_ai, WANTS);
        if (!wantsAi) return fail('wants_ai', 'กรุณาเลือกว่าอยากใช้ AI ช่วยงานไหม');
        const picks = pickSensitive(body.sensitive_picks);
        if ('error' in picks) return picks.error;
        return { ok: true, value: { ...EMPTY_ANSWER, wants_ai: wantsAi, sensitive_picks: picks.value } };
    }

    const tools = pickMany(body.tools, TOOLS);
    if (!tools) return fail('tools', 'ตัวเลือก AI ที่ใช้ไม่ถูกต้อง');
    if (!tools.length) return fail('tools', 'กรุณาเลือก AI ที่ใช้อย่างน้อยหนึ่งตัว');
    const toolsOther = tools.includes(OTHER) ? cleanText(body.tools_other) : '';
    if (tools.includes(OTHER) && !toolsOther) return fail('tools_other', 'เลือก "อื่น ๆ" ไว้ กรุณาพิมพ์ชื่อ AI ที่ใช้');

    const purposes = pickMany(body.purposes, PURPOSES);
    if (!purposes) return fail('purposes', 'ตัวเลือกงานที่ใช้ AI ไม่ถูกต้อง');
    if (!purposes.length) return fail('purposes', 'กรุณาเลือกว่าใช้ทำอะไรอย่างน้อยหนึ่งเรื่อง');
    const purposesOther = purposes.includes(OTHER) ? cleanText(body.purposes_other) : '';
    if (purposes.includes(OTHER) && !purposesOther) return fail('purposes_other', 'เลือก "อื่น ๆ" ไว้ กรุณาพิมพ์ว่าใช้ทำอะไร');

    const frequency = pickOne(body.frequency, FREQUENCIES);
    if (!frequency) return fail('frequency', 'กรุณาเลือกว่าใช้บ่อยแค่ไหน');

    const monthlyCost = pickOne(body.monthly_cost, MONTHLY_COSTS);
    if (!monthlyCost) return fail('monthly_cost', 'กรุณาเลือกช่วงค่าใช้จ่ายต่อเดือน');

    const picks = pickSensitive(body.sensitive_picks);
    if ('error' in picks) return picks.error;

    const usedData = pickMany(body.used_data, USED_DATA_CHOICES);
    if (!usedData) return fail('used_data', 'ตัวเลือกข้อมูลที่เคยใช้กับ AI ไม่ถูกต้อง');
    if (!usedData.length) return fail('used_data', 'กรุณาเลือกข้อมูลที่เคยใช้กับ AI อย่างน้อยหนึ่งข้อ');
    if (usedData.includes(USED_NONE) && usedData.length > 1) {
        return fail('used_data', 'ถ้าเลือก "ไม่เคยใช้ข้อมูลเหล่านี้" เลือกข้ออื่นพร้อมกันไม่ได้');
    }

    return {
        ok: true,
        value: {
            uses_ai: true,
            wants_ai: null,
            tools,
            tools_other: toolsOther || null,
            purposes,
            purposes_other: purposesOther || null,
            frequency,
            monthly_cost: monthlyCost,
            sensitive_picks: picks.value,
            used_data: usedData,
        },
    };
}

/** Closed when switched off, or once the closing time has passed. */
export function isSurveyOpen(config: { is_open: boolean; closes_at: string | Date | null } | null, now: Date = new Date()): boolean {
    if (!config) return true; // no config row yet = still open
    if (!config.is_open) return false;
    if (!config.closes_at) return true;
    return new Date(config.closes_at).getTime() > now.getTime();
}

import {
    DATA_NONE, DATA_TYPES, EMPTY_ANSWER, FREQUENCIES, OTHER, OTHER_MAX_LENGTH, PAYMENTS, PURPOSES, TOOLS,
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

    if (typeof body.uses_ai !== 'boolean') return fail('uses_ai', 'กรุณาตอบข้อ 1 ว่าใช้ AI ในการทำงานไหม');

    // "ไม่ใช้" ends the survey — whatever else was sent is dropped
    if (!body.uses_ai) return { ok: true, value: { ...EMPTY_ANSWER } };

    const tools = pickMany(body.tools, TOOLS);
    if (!tools) return fail('tools', 'ตัวเลือกข้อ 2 ไม่ถูกต้อง');
    if (!tools.length) return fail('tools', 'กรุณาเลือกข้อ 2 อย่างน้อยหนึ่งตัว');
    const toolsOther = tools.includes(OTHER) ? cleanText(body.tools_other) : '';
    if (tools.includes(OTHER) && !toolsOther) return fail('tools_other', 'ข้อ 2 เลือก "อื่น ๆ" กรุณาพิมพ์ชื่อ AI ที่ใช้');

    const purposes = pickMany(body.purposes, PURPOSES);
    if (!purposes) return fail('purposes', 'ตัวเลือกข้อ 3 ไม่ถูกต้อง');
    if (!purposes.length) return fail('purposes', 'กรุณาเลือกข้อ 3 อย่างน้อยหนึ่งเรื่อง');
    const purposesOther = purposes.includes(OTHER) ? cleanText(body.purposes_other) : '';
    if (purposes.includes(OTHER) && !purposesOther) return fail('purposes_other', 'ข้อ 3 เลือก "อื่น ๆ" กรุณาพิมพ์ว่าใช้ทำอะไร');

    const frequency = pickOne(body.frequency, FREQUENCIES);
    if (!frequency) return fail('frequency', 'กรุณาเลือกข้อ 4 ว่าใช้บ่อยแค่ไหน');

    const payment = pickOne(body.payment, PAYMENTS);
    if (!payment) return fail('payment', 'กรุณาเลือกข้อ 5 ว่าฟรีหรือเสียเงิน');

    const dataTypes = pickMany(body.data_types, DATA_TYPES);
    if (!dataTypes) return fail('data_types', 'ตัวเลือกข้อ 6 ไม่ถูกต้อง');
    if (!dataTypes.length) return fail('data_types', 'กรุณาเลือกข้อ 6 อย่างน้อยหนึ่งข้อ');
    if (dataTypes.includes(DATA_NONE) && dataTypes.length > 1) {
        return fail('data_types', 'ข้อ 6 ถ้าเลือก "ไม่เคยใส่ข้อมูลบริษัท" เลือกข้ออื่นพร้อมกันไม่ได้');
    }
    const dataOther = dataTypes.includes(OTHER) ? cleanText(body.data_other) : '';
    if (dataTypes.includes(OTHER) && !dataOther) return fail('data_other', 'ข้อ 6 เลือก "อื่น ๆ" กรุณาพิมพ์ว่าเป็นข้อมูลแบบไหน');

    return {
        ok: true,
        value: {
            uses_ai: true,
            tools,
            tools_other: toolsOther || null,
            purposes,
            purposes_other: purposesOther || null,
            frequency,
            payment,
            data_types: dataTypes,
            data_other: dataOther || null,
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

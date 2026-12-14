/**
 * Who the survey is aimed at: active office staff. Executives and mechanics may still answer
 * (their answers are kept and counted in the totals) but they are not chased and not part of
 * the "X of N answered" target.
 */

export interface Person {
    employee_id: string;
    fullname: string;
    department: string;
    position: string;
    email?: string | null;
}

const EXCLUDED_DEPARTMENTS = ['ผู้บริหาร'];
const EXCLUDED_POSITIONS = ['mechanic'];

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

export function isInTarget(person: Pick<Person, 'department' | 'position'>): boolean {
    if (EXCLUDED_DEPARTMENTS.map(norm).includes(norm(person.department))) return false;
    if (EXCLUDED_POSITIONS.includes(norm(person.position))) return false;
    return true;
}

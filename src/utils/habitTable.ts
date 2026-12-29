import { addDays, endOfMonth, endOfQuarter, endOfWeek, format, getQuarter, startOfMonth, startOfQuarter, startOfWeek, subDays, subMonths, subQuarters, subWeeks } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Habit } from '../types';
import { COMBO_THRESHOLD, isActiveOn, isBadHabit, isLogSatisfied, logTier, unitLabel } from '../game/rules';

export type TableView = 'day' | 'week' | 'month' | 'quarter' | 'q';
export type Tone = 'good' | 'mid' | 'bad' | 'pending' | 'empty';

export interface Cell { tone: Tone; text: string; sub?: string; title: string }
/** Inclusive "yyyy-MM-dd" range; one table row. */
export interface Period { key: string; label: string; from: string; to: string }

const WEEK = { weekStartsOn: 1 as const };
const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const minStr = (a: string, b: string) => (a < b ? a : b);
const maxStr = (a: string, b: string) => (a > b ? a : b);

const rangeLabel = (from: Date, to: Date) => format(from, 'M') === format(to, 'M')
    ? `${format(from, 'd')}–${format(to, 'd MMM', { locale: es })}`
    : `${format(from, 'd MMM', { locale: es })} – ${format(to, 'd MMM', { locale: es })}`;

const dayPeriod = (d: Date): Period => ({ key: iso(d), label: format(d, 'EEE d/M', { locale: es }), from: iso(d), to: iso(d) });

/** Rows for a view, oldest first. Periods that end before `first` (oldest data) or start after today are left out. */
export function buildPeriods(view: TableView, opts: { today: Date; days: number; quarterStart: Date; first: string }): Period[] {
    const { today, days, quarterStart, first } = opts;
    const back = (n: number) => Array.from({ length: n }, (_, i) => n - 1 - i);
    let rows: Period[];

    if (view === 'day') return back(days).map(i => dayPeriod(subDays(today, i)));
    if (view === 'week') {
        rows = back(12).map(i => {
            const s = startOfWeek(subWeeks(today, i), WEEK), e = endOfWeek(s, WEEK);
            return { key: iso(s), label: rangeLabel(s, e), from: iso(s), to: iso(e) };
        });
    } else if (view === 'month') {
        rows = back(12).map(i => {
            const s = startOfMonth(subMonths(today, i));
            return { key: iso(s), label: format(s, 'MMM yyyy', { locale: es }), from: iso(s), to: iso(endOfMonth(s)) };
        });
    } else if (view === 'quarter') {
        rows = back(8).map(i => {
            const s = startOfQuarter(subQuarters(today, i));
            return { key: iso(s), label: `Q${getQuarter(s)} ${format(s, 'yyyy')}`, from: iso(s), to: iso(endOfQuarter(s)) };
        });
    } else {
        // Weeks of one quarter, clipped to its edges
        const end = endOfQuarter(quarterStart);
        rows = [];
        for (let s = quarterStart; s <= end; s = addDays(endOfWeek(s, WEEK), 1)) {
            const from = parse(iso(s));
            const to = parse(minStr(iso(endOfWeek(s, WEEK)), iso(end)));
            rows.push({ key: iso(from), label: rangeLabel(from, to), from: iso(from), to: iso(to) });
        }
    }
    return rows.filter(p => p.to >= first && p.from <= iso(today));
}

/** Day a habit starts counting: its creation, or its first log if that was backfilled earlier. */
export function habitStart(habit: Habit, values: Map<string, number>): string {
    let start = habit.createdAt ? habit.createdAt.slice(0, 10) : '9999-12-31';
    for (const d of values.keys()) start = minStr(start, d);
    return start;
}

export function formatAmount(value: number, unit?: string | null): string {
    const u = unitLabel(unit);
    if (u !== 'min' || value < 60) return `${value} ${u}`.trim();
    const m = value % 60;
    return `${Math.floor(value / 60)} h${m ? ` ${m}` : ''}`;
}

const EMPTY: Cell = { tone: 'empty', text: '', title: 'Sin datos' };

/** `values` maps "yyyy-MM-dd" to the logged value of this habit. */
export function dayCell(habit: Habit, values: Map<string, number>, date: string, today: string): Cell {
    const value = values.get(date) ?? 0;
    if (date > today || date < habitStart(habit, values)) return EMPTY;

    if (isBadHabit(habit)) {
        if (value > 0) return { tone: 'bad', text: String(value), title: `${value} ${value === 1 ? 'recaída' : 'recaídas'}` };
        return { tone: date === today ? 'pending' : 'good', text: '0', title: date === today ? 'Sin recaídas por ahora' : 'Día limpio' };
    }

    const boolean = habit.metricType === 'boolean';
    const text = boolean ? (value >= 1 ? '✓' : '✗') : formatAmount(value, habit.unit);
    const tier = logTier(habit, value);
    if (tier === 'full') return { tone: 'good', text, title: 'Cumplido' };
    if (tier === 'minimum') return { tone: 'mid', text, title: 'Mínimo viable' };
    if (habit.frequency !== 'daily') return value > 0 ? { tone: 'mid', text, title: 'Parcial' } : EMPTY;
    if (!isActiveOn(habit, date)) return { ...EMPTY, text: value > 0 ? text : '', title: 'Día libre' };
    if (date === today) return { tone: 'pending', text: value > 0 ? text : '·', title: 'Pendiente' };
    return { tone: 'bad', text, title: 'No cumplido' };
}

const toneFor = (ratio: number): Tone => (ratio >= COMBO_THRESHOLD ? 'good' : ratio >= 0.5 ? 'mid' : 'bad');

/** A habit summed over a period. Today only counts once it is done. */
export function periodCell(habit: Habit, values: Map<string, number>, period: Pick<Period, 'from' | 'to'>, today: string): Cell {
    const from = maxStr(period.from, habitStart(habit, values));
    const to = minStr(period.to, today);
    if (from > to) return EMPTY;

    let days = 0, due = 0, done = 0, total = 0, logged = 0, clean = 0;
    for (let d = parse(from); iso(d) <= to; d = addDays(d, 1)) {
        const date = iso(d);
        const value = values.get(date) ?? 0;
        days++;
        total += value;
        if (value > 0) logged++; else clean++;
        const ok = isLogSatisfied(habit, value);
        if (ok) done++;
        if (ok || (isActiveOn(habit, date) && date !== today)) due++;
    }

    if (isBadHabit(habit)) {
        const title = `${total} ${total === 1 ? 'recaída' : 'recaídas'} · ${clean} de ${days} días limpios`;
        return { tone: total === 0 ? 'good' : clean / days >= COMBO_THRESHOLD ? 'mid' : 'bad', text: String(total), sub: `${clean}/${days} limpios`, title };
    }

    const amount = habit.metricType === 'boolean' ? undefined : formatAmount(total, habit.unit);
    if (habit.frequency === 'daily') {
        if (due === 0) return { tone: 'pending', text: '·', sub: amount, title: 'Pendiente' };
        const pct = Math.round((done / due) * 100);
        return { tone: toneFor(done / due), text: `${done}/${due}`, sub: amount ?? `${pct}%`, title: `${done} de ${due} días (${pct}%)${amount ? ` · ${amount} en total` : ''}` };
    }

    // "N times per week/month": the goal is prorated to the days covered
    const cycle = habit.frequency === 'weekly' ? 7 : 30.44;
    const times = habit.metricType === 'boolean' ? logged : Math.floor(total / (habit.targetValue || 1));
    const expected = Math.max(1, Math.round((habit.goal || 1) * days / cycle));
    const unfinished = days < Math.floor(cycle) && times < expected;
    return { tone: unfinished ? 'pending' : toneFor(times / expected), text: `${times}/${expected}`, sub: amount, title: `${times} de ${expected} veces` };
}

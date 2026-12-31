import { addDays, differenceInCalendarDays, endOfMonth, endOfQuarter, endOfWeek, format, getQuarter, startOfMonth, startOfQuarter, startOfWeek, subDays, subMonths, subQuarters, subWeeks } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Habit } from '../types';
import { localDay } from './dateHelpers';
import { COMBO_THRESHOLD, amountText, habitTags, isActiveOn, isBadHabit, isDuration, isLimit, isWeight, isLogCompleted, isLogSatisfied, logTier, skipsDaysOff, slipsOf, timesDone, unitLabel } from '../game/rules';
import { holidayName, isDayOff } from '../game/holidays';

export type TableView = 'day' | 'week' | 'month' | 'quarter';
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
export function buildPeriods(view: TableView, opts: { today: Date; days: number; first: string }): Period[] {
    const { today, days, first } = opts;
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
    } else {
        rows = back(8).map(i => {
            const s = startOfQuarter(subQuarters(today, i));
            return { key: iso(s), label: `Q${getQuarter(s)} ${format(s, 'yyyy')}`, from: iso(s), to: iso(endOfQuarter(s)) };
        });
    }
    return rows.filter(p => p.to >= first && p.from <= iso(today));
}

/** Day a habit starts counting: its creation, or its first log if that was backfilled earlier. */
export function habitStart(habit: Habit, values: Map<string, number>): string {
    let start = habit.createdAt ? localDay(habit.createdAt) : '9999-12-31';
    for (const d of values.keys()) start = minStr(start, d);
    return start;
}

export function formatAmount(value: number, unit?: string | null): string {
    if (isDuration(unit)) return amountText(value, unit);
    if (isWeight(unit)) return `${amountText(value, unit)} kg`;
    const u = unitLabel(unit);
    if (u !== 'min' || value < 60) return `${value} ${u}`.trim();
    const m = value % 60;
    return `${Math.floor(value / 60)} h${m ? ` ${m}` : ''}`;
}

/** Several logs in one figure: the average for weight, the total otherwise. */
function combined(habit: Habit, amounts: number[]): string | undefined {
    if (habit.metricType === 'boolean') return undefined;
    const total = amounts.reduce((a, b) => a + b, 0);
    if (!isWeight(habit.unit)) return formatAmount(total, habit.unit);
    const logged = amounts.filter(v => v > 0).length;
    return logged ? formatAmount(Math.round(total / logged), habit.unit) : undefined;
}

const EMPTY: Cell = { tone: 'empty', text: '', title: 'Sin datos' };

/** `values` maps "yyyy-MM-dd" to the logged value of this habit. */
export function dayCell(habit: Habit, values: Map<string, number>, date: string, today: string): Cell {
    const value = values.get(date) ?? 0;
    if (date > today || date < habitStart(habit, values)) return EMPTY;

    if (isLimit(habit)) {
        if (value <= 0) return { tone: 'pending', text: '·', title: date === today ? 'Pendiente' : 'Sin registro' };
        const limit = amountText(habit.targetValue, habit.unit);
        return slipsOf(habit, value) > 0
            ? { tone: 'bad', text: formatAmount(value, habit.unit), title: `Te pasaste de ${limit}` }
            : { tone: 'good', text: formatAmount(value, habit.unit), title: `Dentro del límite de ${limit}` };
    }
    if (isBadHabit(habit)) {
        if (value > 0) return { tone: 'bad', text: String(value), title: `${value} ${value === 1 ? 'recaída' : 'recaídas'}` };
        return { tone: date === today ? 'pending' : 'good', text: '0', title: date === today ? 'Sin recaídas por ahora' : 'Día limpio' };
    }

    const boolean = habit.metricType === 'boolean';
    const text = boolean || (isWeight(habit.unit) && value <= 0) ? (value >= 1 ? '✓' : '✗') : formatAmount(value, habit.unit);
    const tier = logTier(habit, value);
    if (tier === 'full') return { tone: 'good', text, title: 'Cumplido' };
    if (tier === 'minimum') return { tone: 'mid', text, title: 'Mínimo viable' };
    if (!isActiveOn(habit, date)) return { ...EMPTY, text: value > 0 ? text : '', title: skipsDaysOff(habit.activeDays) && isDayOff(date, habit.daysOff) ? `No laborable${holidayName(date) ? `: ${holidayName(date)}` : ''}` : 'Día libre' };
    if (date === today) return { tone: 'pending', text: value > 0 ? text : '·', title: 'Pendiente' };
    return { tone: 'bad', text, title: 'No cumplido' };
}

const toneFor = (ratio: number): Tone => (ratio >= COMBO_THRESHOLD ? 'good' : ratio >= 0.5 ? 'mid' : 'bad');

/** A habit summed over a period. Today only counts once it is done. */
export function periodCell(habit: Habit, values: Map<string, number>, period: Pick<Period, 'from' | 'to'>, today: string): Cell {
    const from = maxStr(period.from, habitStart(habit, values));
    const to = minStr(period.to, today);
    if (from > to) return EMPTY;

    const amounts: number[] = [];
    let days = 0, due = 0, done = 0, total = 0, logged = 0, clean = 0;
    for (let d = parse(from); iso(d) <= to; d = addDays(d, 1)) {
        const date = iso(d);
        const value = values.get(date) ?? 0;
        days++;
        total += value;
        amounts.push(value);
        if (value > 0) logged++; else clean++;
        const ok = isLogSatisfied(habit, value);
        if (ok) done++;
        if (ok || (isActiveOn(habit, date) && date !== today)) due++;
    }

    if (isLimit(habit)) {
        if (logged === 0) return { tone: 'pending', text: '·', title: 'Sin registros' };
        const within = amounts.filter(v => isLogCompleted(habit, v)).length;
        const mean = amountText(Math.round(total / logged), habit.unit);
        return { tone: toneFor(within / logged), text: `${within}/${logged}`, sub: `prom. ${mean}`, title: `${within} de ${logged} días registrados dentro del límite · promedio ${mean}` };
    }
    if (isBadHabit(habit)) {
        const title = `${total} ${total === 1 ? 'recaída' : 'recaídas'} · ${clean} de ${days} días limpios`;
        return { tone: total === 0 ? 'good' : clean / days >= COMBO_THRESHOLD ? 'mid' : 'bad', text: String(total), sub: `${clean}/${days} limpios`, title };
    }

    const amount = combined(habit, amounts);
    if (habit.frequency === 'daily') {
        if (due === 0) return { tone: 'pending', text: '·', sub: amount, title: 'Pendiente' };
        const pct = Math.round((done / due) * 100);
        // For hours (sleep, work) the daily average says more than the sum
        const average = isDuration(habit.unit) && logged > 0 ? `prom. ${amountText(Math.round(total / logged), habit.unit)}` : undefined;
        return { tone: toneFor(done / due), text: `${done}/${due}`, sub: average ?? amount ?? `${pct}%`, title: `${done} de ${due} días (${pct}%)${amount ? ` · ${amount} ${isWeight(habit.unit) ? 'de promedio' : 'en total'}` : ''}` };
    }

    // "N times per week/month": judged against the goal of its own week/month, prorated over longer ranges
    const cycle = habit.frequency === 'weekly' ? 7 : 30.44;
    const goal = habit.goal || 1;
    const own = differenceInCalendarDays(parse(period.to), parse(period.from)) + 1 <= Math.ceil(cycle);
    const target = habit.targetValue || 1;
    const times = timesDone(habit, amounts);
    const expected = own ? goal : Math.max(1, Math.round(goal * days / cycle));
    const title = `${times} de ${expected} ${expected === 1 ? 'vez' : 'veces'}`;
    if (!own) return { tone: toneFor(times / expected), text: `${times}/${expected}`, title };

    const text = amount !== undefined && goal === 1 ? amount : goal === 1 ? (times ? '✓' : '✗') : `${times}/${goal}`;
    const sub = goal > 1 && total > 0 ? amount : undefined;
    if (times >= goal) return { tone: 'good', text, sub, title: 'Cumplido' };
    // Still time left, or the habit started halfway through
    if (period.to >= today || from > period.from) return { tone: 'pending', text: total > 0 ? text : '·', sub, title: 'Pendiente' };
    const ratio = habit.metricType === 'boolean' || goal > 1 ? times / goal : total / (target * goal);
    return { tone: ratio >= 0.5 ? 'mid' : 'bad', text, sub, title: 'No cumplido' };
}

/** One day of a "N times per week/month" habit: a missing day isn't a failure, it's just not one of the N. */
export function sessionCell(habit: Habit, value: number): Cell {
    if (value <= 0) return { tone: 'pending', text: '·', title: 'Sin registro' };
    const text = habit.metricType === 'boolean' ? '✓' : formatAmount(value, habit.unit);
    return logTier(habit, value) === 'full'
        ? { tone: 'good', text, title: 'Cuenta como una vez' }
        : { tone: 'mid', text, title: `No llega a ${formatAmount(habit.targetValue, habit.unit)}` };
}

/** Times done over any range, without judging it against a goal. */
export function sessionTotal(habit: Habit, values: Map<string, number>, from: string, to: string): Cell {
    const inRange = [...values].filter(([d]) => d >= from && d <= to).map(([, v]) => v);
    const times = timesDone(habit, inRange);
    const label = `${times} ${times === 1 ? 'vez' : 'veces'}`;
    return { tone: 'pending', text: label, sub: combined(habit, inRange), title: label };
}

/** Progress in the current week/month: "1/3 esta semana". */
export function sessionProgress(habit: Habit, values: Map<string, number>, today: string): string {
    const now = parse(today);
    const weekly = habit.frequency === 'weekly';
    const from = iso(weekly ? startOfWeek(now, WEEK) : startOfMonth(now));
    const to = iso(weekly ? endOfWeek(now, WEEK) : endOfMonth(now));
    const times = timesDone(habit, [...values].filter(([d]) => d >= from && d <= to).map(([, v]) => v));
    return `${times}/${habit.goal} ${weekly ? 'esta semana' : 'este mes'}`;
}

/** Days of a period that can be logged, newest first. */
export function loggableDays(period: Pick<Period, 'from' | 'to'>, today: string): Period[] {
    const days: Period[] = [];
    for (let d = parse(minStr(period.to, today)); iso(d) >= period.from; d = subDays(d, 1)) days.push(dayPeriod(d));
    return days;
}

/** Habits done N times per week/month are logged day by day. */
export const isSessionHabit = (habit: Habit) => !isBadHabit(habit) && habit.frequency !== 'daily' && (habit.goal || 1) > 1;

/**
 * Weekly habits show in the weekly view and monthly ones in the monthly view, plus the daily view when they are done
 * several times (each time happens on a day). Daily ones show everywhere.
 */
export const showsIn = (habit: Habit, view: TableView) =>
    isBadHabit(habit) || habit.frequency === 'daily' || (view === 'day' && isSessionHabit(habit)) || habit.frequency === (view === 'week' ? 'weekly' : view === 'month' ? 'monthly' : null);

/** Log writes that leave `value` as the period's total: all of it on one day (the last logged one, else the latest possible). */
export function periodEdits(values: Map<string, number>, period: Pick<Period, 'from' | 'to'>, today: string, value: number) {
    const dates = [...values.keys()].filter(d => d >= period.from && d <= period.to).sort();
    const day = dates.pop() ?? minStr(period.to, today);
    return [...dates.map(date => ({ date, value: 0 })), { date: day, value }];
}

export const BAD_GROUP = 'Malos hábitos';
const groupKey = (h: Habit) => (isBadHabit(h) ? BAD_GROUP : habitTags(h)[0] ?? 'Sin etiqueta');

/** Columns grouped by first tag, in order of first appearance; bad habits always last. */
export function groupColumns(habits: Habit[]): [string, Habit[]][] {
    const map = new Map<string, Habit[]>();
    for (const h of [...habits.filter(h => !isBadHabit(h)), ...habits.filter(isBadHabit)]) {
        map.set(groupKey(h), [...(map.get(groupKey(h)) ?? []), h]);
    }
    return [...map.entries()];
}

function moveTo<T>(list: T[], from: number, to: number) {
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
}

/** Ids of the whole list after moving a column to the place of another one of its group (null = not possible). */
export function moveColumn(habits: Habit[], id: string, targetId: string): string[] | null {
    const groups = groupColumns(habits);
    const group = groups.find(([, list]) => list.some(h => h.id === id));
    const from = group?.[1].findIndex(h => h.id === id) ?? -1;
    const to = group?.[1].findIndex(h => h.id === targetId) ?? -1;
    if (!group || from < 0 || to < 0 || from === to) return null;
    group[1] = moveTo(group[1], from, to);
    return groups.flatMap(([, list]) => list.map(h => h.id));
}

/** Same, moving a whole group of columns. */
export function moveGroup(habits: Habit[], key: string, targetKey: string): string[] | null {
    const groups = groupColumns(habits);
    const from = groups.findIndex(([k]) => k === key);
    const to = groups.findIndex(([k]) => k === targetKey);
    if (from < 0 || to < 0 || from === to) return null;
    return moveTo(groups, from, to).flatMap(([, list]) => list.map(h => h.id));
}

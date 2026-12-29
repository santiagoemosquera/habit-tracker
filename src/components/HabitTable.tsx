import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addQuarters, format, getQuarter, startOfQuarter } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useHabits } from '../context/HabitContext';
import { habitTags, isBadHabit } from '../game/rules';
import { buildPeriods, dayCell, habitStart, periodCell, type Cell, type TableView, type Tone } from '../utils/habitTable';
import { cn } from '../utils/cn';
import type { Habit } from '../types';

const VIEWS: { key: TableView; label: string }[] = [
    { key: 'day', label: 'Diaria' },
    { key: 'week', label: 'Semanal' },
    { key: 'month', label: 'Mensual' },
    { key: 'quarter', label: 'Trimestral' },
    { key: 'q', label: 'Q' },
];
const DAY_OPTIONS = [7, 14, 21, 30];

const TONES: Record<Tone, string> = {
    good: 'bg-emerald-200 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-100',
    mid: 'bg-amber-200 text-amber-950 dark:bg-amber-500/30 dark:text-amber-100',
    bad: 'bg-rose-300 text-rose-950 dark:bg-rose-500/35 dark:text-rose-100',
    pending: 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-slate-400',
    empty: 'bg-white text-slate-400 dark:bg-zinc-900',
};
const BORDER = 'border-b border-r border-slate-300 dark:border-zinc-700';
const HEAD = 'bg-indigo-100 text-slate-800 dark:bg-indigo-950 dark:text-slate-100';
const segment = (active: boolean) => cn(
    'px-2 sm:px-3 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap',
    active ? 'bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
);

/** Spreadsheet view of the given habits: one row per period, one column per habit, grouped by first tag. */
const HabitTable: React.FC<{ habits: Habit[] }> = ({ habits }) => {
    const { logs } = useHabits();
    const [view, setView] = useState<TableView>('day');
    const [days, setDays] = useState(7);
    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');
    const [quarterStart, setQuarterStart] = useState(() => startOfQuarter(today));

    const groups = useMemo(() => {
        const map = new Map<string, Habit[]>();
        for (const h of [...habits.filter(h => !isBadHabit(h)), ...habits.filter(isBadHabit)]) {
            const key = isBadHabit(h) ? 'Malos hábitos' : habitTags(h)[0] ?? 'Sin etiqueta';
            map.set(key, [...(map.get(key) ?? []), h]);
        }
        return [...map.entries()];
    }, [habits]);
    const columns = groups.flatMap(([, list]) => list);

    const values = useMemo(() => {
        const map = new Map<string, Map<string, number>>(habits.map(h => [h.id, new Map<string, number>()]));
        for (const l of logs) map.get(l.habitId)?.set(l.date, l.value);
        return map;
    }, [habits, logs]);

    const first = columns.reduce((min, h) => {
        const start = habitStart(h, values.get(h.id)!);
        return start < min ? start : min;
    }, todayStr);
    const periods = buildPeriods(view, { today, days, quarterStart, first });

    const renderCell = (key: string, cell: Cell) => (
        <td key={key} title={cell.title} className={cn('px-2 py-1.5 text-center font-bold tabular-nums whitespace-nowrap', BORDER, TONES[cell.tone])}>
            {cell.text}
            {cell.sub && <span className="block text-[11px] font-medium opacity-75">{cell.sub}</span>}
        </td>
    );

    const canGoBack = format(quarterStart, 'yyyy-MM-dd') > first;
    const canGoForward = quarterStart < startOfQuarter(today);

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
                <div className="flex max-w-full overflow-x-auto bg-slate-100 dark:bg-zinc-800 rounded-xl p-1">
                    {VIEWS.map(v => (
                        <button key={v.key} onClick={() => setView(v.key)} aria-pressed={view === v.key} className={segment(view === v.key)}>{v.label}</button>
                    ))}
                </div>
                {view === 'day' && (
                    <div className="flex items-center bg-slate-100 dark:bg-zinc-800 rounded-xl p-1">
                        {DAY_OPTIONS.map(n => (
                            <button key={n} onClick={() => setDays(n)} aria-pressed={days === n} className={segment(days === n)}>{n}</button>
                        ))}
                        <span className="px-2 text-sm text-slate-500">días</span>
                    </div>
                )}
                {view === 'q' && (
                    <div className="flex items-center gap-1">
                        <button disabled={!canGoBack} onClick={() => setQuarterStart(q => addQuarters(q, -1))} aria-label="Trimestre anterior"
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-30"><ChevronLeft size={18} /></button>
                        <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">Q{getQuarter(quarterStart)} {format(quarterStart, 'yyyy')}</span>
                        <button disabled={!canGoForward} onClick={() => setQuarterStart(q => addQuarters(q, 1))} aria-label="Trimestre siguiente"
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-30"><ChevronRight size={18} /></button>
                    </div>
                )}
            </div>

            <div className="overflow-x-auto rounded-xl border-t border-l border-slate-300 dark:border-zinc-700">
                <table className="w-full text-sm border-separate border-spacing-0">
                    <thead>
                        <tr>
                            <th rowSpan={2} className={cn('sticky left-0 z-10 px-3 py-2 text-left align-bottom', BORDER, HEAD)}>
                                {view === 'day' ? 'Día' : view === 'month' ? 'Mes' : view === 'quarter' ? 'Trimestre' : 'Semana'}
                            </th>
                            {groups.map(([name, list]) => (
                                <th key={name} colSpan={list.length} className={cn('px-2 py-1.5 font-bold', BORDER, HEAD)}>{name}</th>
                            ))}
                        </tr>
                        <tr>
                            {columns.map(h => (
                                <th key={h.id} className={cn('px-2 py-1.5 font-semibold min-w-24 max-w-40 align-bottom leading-tight', BORDER, HEAD)}>
                                    <Link to={`/habits/${h.id}`} className="hover:underline">{h.name}</Link>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {periods.map(p => (
                            <tr key={p.key}>
                                <th scope="row" className={cn('sticky left-0 z-10 px-3 py-1.5 text-left font-medium whitespace-nowrap bg-white dark:bg-zinc-900 text-slate-700 dark:text-slate-200', BORDER,
                                    p.from <= todayStr && p.to >= todayStr && 'font-black')}>{p.label}</th>
                                {columns.map(h => renderCell(h.id, view === 'day'
                                    ? dayCell(h, values.get(h.id)!, p.from, todayStr)
                                    : periodCell(h, values.get(h.id)!, p, todayStr)))}
                            </tr>
                        ))}
                    </tbody>
                    {periods.length > 1 && (
                        <tfoot>
                            <tr>
                                <th scope="row" className={cn('sticky left-0 z-10 px-3 py-1.5 text-left', BORDER, HEAD)}>Total</th>
                                {columns.map(h => renderCell(h.id, periodCell(h, values.get(h.id)!, { from: periods[0].from, to: periods[periods.length - 1].to }, todayStr)))}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            <p className="text-xs text-slate-500">
                {view === 'day'
                    ? 'Verde: cumplido o sin recaídas. Amarillo: mínimo viable. Rojo: no cumplido o recaída. Gris: hoy, pendiente. En blanco: día libre o el hábito todavía no existía.'
                    : 'Hábitos: días cumplidos sobre días que tocaban; verde desde 80%, amarillo desde 50%, rojo por debajo. Malos hábitos: recaídas; verde si no hubo, amarillo con 80% o más de días limpios.'}
            </p>
        </div>
    );
};

export default HabitTable;

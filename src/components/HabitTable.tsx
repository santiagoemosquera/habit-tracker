import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { useHabits } from '../context/HabitContext';
import { amountText, isBadHabit, isTypedText, isWeight, parseAmount } from '../game/rules';
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { BAD_GROUP, buildPeriods, groupColumns, moveColumn, moveGroup, dayCell, formatAmount, habitStart, isSessionHabit, loggableDays, sessionProgress, sessionTotal, periodCell, periodEdits, sessionCell, showsIn, type Cell, type Period, type TableView, type Tone } from '../utils/habitTable';
import { cn } from '../utils/cn';
import type { Habit } from '../types';

const VIEWS: { key: TableView; label: string }[] = [
    { key: 'day', label: 'Diaria' },
    { key: 'week', label: 'Semanal' },
    { key: 'month', label: 'Mensual' },
    { key: 'quarter', label: 'Trimestral' },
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

/** An editable cell: yes/no habits toggle on click, amounts and relapses are typed in. */
const EditableCell: React.FC<{ habit: Habit; cell: Cell; value: number; label: string; startOpen?: boolean; onSave: (value: number) => void }> = ({ habit, cell, value, label, startOpen = false, onSave }) => {
    const [draft, setDraft] = useState<string | null>(startOpen ? '' : null);
    const editing = useRef(startOpen); // closing the input can also fire blur: save only once
    const toggles = habit.metricType === 'boolean' && !isBadHabit(habit);

    const close = (save: boolean) => {
        if (!editing.current) return;
        editing.current = false;
        const next = parseAmount(draft ?? '', habit.unit);
        if (save && next !== null && next !== value) onSave(next);
        setDraft(null);
    };

    const invalid = draft !== null && parseAmount(draft, habit.unit) === null;

    return (
        <td className={cn('p-0 text-center font-bold tabular-nums whitespace-nowrap', BORDER, TONES[cell.tone])}>
            {draft === null ? (
                <button
                    title={`${cell.title} · tocá para cambiar`}
                    aria-label={`${label}: ${cell.title}`}
                    onClick={() => {
                        if (toggles) return onSave(value >= 1 ? 0 : 1);
                        editing.current = true;
                        setDraft(value > 0 ? amountText(value, habit.unit) : '');
                    }}
                    className="block w-full min-h-9 px-2 py-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500"
                >
                    {cell.text || '\u00a0'}
                </button>
            ) : (
                <input
                    autoFocus
                    type={isTypedText(habit.unit) ? 'text' : 'number'}
                    inputMode={isWeight(habit.unit) ? 'decimal' : 'numeric'}
                    min={0}
                    step={1}
                    value={draft}
                    placeholder={isWeight(habit.unit) ? '72,5' : isTypedText(habit.unit) ? '7:30' : '0'}
                    aria-invalid={invalid}
                    aria-label={label}
                    onChange={e => setDraft(e.target.value)}
                    onBlur={() => close(true)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && !invalid) close(true);
                        if (e.key === 'Escape') {
                            e.stopPropagation();
                            close(false);
                        }
                    }}
                    className={cn("w-20 h-9 text-center text-base sm:text-sm font-bold bg-white dark:bg-zinc-950 text-slate-900 dark:text-white outline-2 -outline-offset-2", invalid ? "outline-red-600" : "outline-indigo-500")}
                />
            )}
        </td>
    );
};

/** The two arrows that move a column or a group in ordering mode. */
const MoveArrows: React.FC<{ name: string; onLeft?: () => void; onRight?: () => void }> = ({ name, onLeft, onRight }) => (
    <span className="flex justify-center gap-1">
        {([[onLeft, 'izquierda', ChevronLeft], [onRight, 'derecha', ChevronRight]] as const).map(([move, side, Icon]) => (
            <button key={side} type="button" disabled={!move} onClick={move} aria-label={`Mover ${name} a la ${side}`}
                className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-indigo-200 dark:hover:bg-indigo-800 disabled:opacity-25">
                <Icon size={18} />
            </button>
        ))}
    </span>
);

/** Logs a "N times per week/month" habit day by day. */
const PeriodEditor: React.FC<{ habit: Habit; period: Period; values: Map<string, number>; today: string; onSave: (date: string, value: number) => void; onClose: () => void }> = ({ habit, period, values, today, onSave, onClose }) => {
    const summary = periodCell(habit, values, period, today);
    const boolean = habit.metricType === 'boolean';
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onKeyDown={e => e.key === 'Escape' && onClose()}>
            <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
            <div role="dialog" aria-modal="true" aria-label={`${habit.name}, ${period.label}`}
                className="relative w-full max-w-sm max-h-[80vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 p-5 shadow-xl">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="text-lg font-bold leading-snug text-slate-900 dark:text-white">{habit.name}</h3>
                        <p className="text-sm text-slate-500">{period.label} · {summary.text === '·' ? `0/${habit.goal}` : summary.text} veces{boolean || isWeight(habit.unit) ? '' : ` de ${formatAmount(habit.targetValue, habit.unit)}`}</p>
                    </div>
                    <button onClick={onClose} aria-label="Cerrar" className="p-2 -mr-2 -mt-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"><X size={18} /></button>
                </div>
                <table className="mt-4 w-full text-sm border-separate border-spacing-0 border-t border-l border-slate-300 dark:border-zinc-700">
                    <tbody>
                        {loggableDays(period, today).map(d => (
                            <tr key={d.key}>
                                <th scope="row" className={cn('px-3 py-1.5 text-left font-medium text-slate-700 dark:text-slate-200', BORDER)}>{d.from === today ? 'Hoy' : d.label}</th>
                                <EditableCell
                                    habit={habit}
                                    cell={sessionCell(habit, values.get(d.from) ?? 0)}
                                    value={values.get(d.from) ?? 0}
                                    label={`${habit.name}, ${d.label}`}
                                    startOpen={!boolean && d.from === today && !values.get(d.from)}
                                    onSave={v => onSave(d.from, v)}
                                />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

/** Spreadsheet view of the given habits: one row per period, one column per habit, grouped by first tag. */
const HabitTable: React.FC<{ habits: Habit[] }> = ({ habits: allHabits }) => {
    const { habits: everyHabit, logs, toggleHabitCompletion, reorderHabits } = useHabits();
    const [ordering, setOrdering] = useState(false);
    const [dragged, setDragged] = useState<string | null>(null);
    const [dropOn, setDropOn] = useState<string | null>(null);
    const [view, setView] = useState<TableView>('day');
    const [days, setDays] = useState(7);
    const [editor, setEditor] = useState<{ habitId: string; period: Period } | null>(null);
    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');

    const habits = useMemo(() => allHabits.filter(h => showsIn(h, view)), [allHabits, view]);

    const groups = useMemo(() => groupColumns(habits), [habits]);
    const goodGroups = groups.filter(([name]) => name !== BAD_GROUP).map(([name]) => name);

    // Moves apply to the whole list, so habits hidden by the view or the filter keep their place
    const allOf = (bad: boolean) => everyHabit.filter(h => !h.archived && isBadHabit(h) === bad).sort((a, b) => a.order - b.order);
    const saveOrder = (ids: string[] | null) => { if (ids) reorderHabits(ids); };
    const placeColumn = (h: Habit, targetId?: string) => targetId ? () => saveOrder(moveColumn(allOf(isBadHabit(h)), h.id, targetId)) : undefined;
    const placeGroup = (name: string, target?: string) => target ? () => saveOrder(moveGroup(allOf(false), name, target)) : undefined;
    const endDrag = () => { setDragged(null); setDropOn(null); };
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
    const periods = buildPeriods(view, { today, days, first });

    const editorHabit = editor && columns.find(h => h.id === editor.habitId);

    const renderCell = (key: string, cell: Cell, onOpen?: () => void, label?: string) => onOpen ? (
        <td key={key} className={cn('p-0 text-center font-bold tabular-nums whitespace-nowrap', BORDER, TONES[cell.tone])}>
            <button onClick={onOpen} title={`${cell.title} · tocá para cargar por día`} aria-label={`${label}: ${cell.title}`}
                className="block w-full min-h-9 px-2 py-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500">
                {cell.text || '\u00a0'}
                {cell.sub && <span className="block text-[11px] font-medium opacity-75">{cell.sub}</span>}
            </button>
        </td>
    ) : (
        <td key={key} title={cell.title} className={cn('px-2 py-1.5 text-center font-bold tabular-nums whitespace-nowrap', BORDER, TONES[cell.tone])}>
            {cell.text}
            {cell.sub && <span className="block text-[11px] font-medium opacity-75">{cell.sub}</span>}
        </td>
    );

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
                {(columns.length > 1) && (
                    <button onClick={() => { setOrdering(o => !o); endDrag(); }} aria-pressed={ordering}
                        className={cn('flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold transition-colors',
                            ordering ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white')}>
                        {ordering ? <><Check size={16} /> Listo</> : <><ArrowLeftRight size={16} /> Ordenar columnas</>}
                    </button>
                )}
            </div>

            {ordering && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Usá las flechas o arrastrá una columna dentro de su grupo. Los grupos salen de la primera etiqueta de cada hábito: para pasarlo a otro, cambiásela.
                </p>
            )}

            {columns.length === 0 ? (
                <p className="text-center text-slate-500 py-10">No hay hábitos para esta vista con el filtro elegido.</p>
            ) : <div className="overflow-x-auto rounded-xl border-t border-l border-slate-300 dark:border-zinc-700">
                <table className="w-full text-sm border-separate border-spacing-0">
                    <thead>
                        <tr>
                            <th rowSpan={2} className={cn('sticky left-0 z-10 px-3 py-2 text-left align-bottom', BORDER, HEAD)}>
                                {view === 'day' ? 'Día' : view === 'month' ? 'Mes' : view === 'quarter' ? 'Trimestre' : 'Semana'}
                            </th>
                            {groups.map(([name, list]) => (
                                <th key={name} colSpan={list.length} className={cn('px-2 py-1.5 font-bold', BORDER, HEAD)}>
                                    {name}
                                    {ordering && name !== BAD_GROUP && goodGroups.length > 1 && (
                                        <MoveArrows name={`el grupo ${name}`}
                                            onLeft={placeGroup(name, goodGroups[goodGroups.indexOf(name) - 1])}
                                            onRight={placeGroup(name, goodGroups[goodGroups.indexOf(name) + 1])} />
                                    )}
                                </th>
                            ))}
                        </tr>
                        <tr>
                            {groups.flatMap(([, list]) => list.map((h, i) => (
                                <th key={h.id}
                                    draggable={ordering}
                                    onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', h.name); setDragged(h.id); }}
                                    onDragOver={e => { if (dragged && list.some(x => x.id === dragged)) { e.preventDefault(); setDropOn(h.id); } }}
                                    onDrop={e => { e.preventDefault(); const from = list.find(x => x.id === dragged); if (from) placeColumn(from, h.id)?.(); endDrag(); }}
                                    onDragEnd={endDrag}
                                    className={cn('px-2 py-1.5 font-semibold min-w-24 max-w-40 align-bottom leading-tight', BORDER, HEAD,
                                        ordering && 'cursor-grab', dragged === h.id && 'opacity-50', dropOn === h.id && dragged !== h.id && 'outline-2 -outline-offset-2 outline-indigo-500')}>
                                    {ordering ? h.name : <Link to={`/habits/${h.id}`} className="hover:underline">{h.name}</Link>}
                                    {ordering && list.length > 1 && <MoveArrows name={h.name} onLeft={placeColumn(h, list[i - 1]?.id)} onRight={placeColumn(h, list[i + 1]?.id)} />}
                                    {view === 'day' && isSessionHabit(h) && <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">{sessionProgress(h, values.get(h.id)!, todayStr)}</span>}
                                </th>
                            )))}
                        </tr>
                    </thead>
                    <tbody>
                        {periods.map(p => (
                            <tr key={p.key}>
                                <th scope="row" className={cn('sticky left-0 z-10 px-3 py-1.5 text-left font-medium whitespace-nowrap bg-white dark:bg-zinc-900 text-slate-700 dark:text-slate-200', BORDER,
                                    p.from <= todayStr && p.to >= todayStr && 'font-black')}>{p.label}</th>
                                {columns.map(h => view === 'day' ? (
                                    <EditableCell
                                        key={h.id}
                                        habit={h}
                                        cell={isSessionHabit(h) ? sessionCell(h, values.get(h.id)!.get(p.from) ?? 0) : dayCell(h, values.get(h.id)!, p.from, todayStr)}
                                        value={values.get(h.id)!.get(p.from) ?? 0}
                                        label={`${h.name}, ${p.label}`}
                                        onSave={v => toggleHabitCompletion(h.id, p.from, v)}
                                    />
                                ) : h.frequency !== 'daily' && !isBadHabit(h) && (h.goal || 1) === 1 ? (
                                    <EditableCell
                                        key={h.id}
                                        habit={h}
                                        cell={periodCell(h, values.get(h.id)!, p, todayStr)}
                                        value={[...values.get(h.id)!].reduce((sum, [d, v]) => (d >= p.from && d <= p.to ? sum + v : sum), 0)}
                                        label={`${h.name}, ${p.label}`}
                                        onSave={v => periodEdits(values.get(h.id)!, p, todayStr, v).forEach(e => toggleHabitCompletion(h.id, e.date, e.value))}
                                    />
                                ) : h.frequency !== 'daily' && !isBadHabit(h) ? (
                                    renderCell(h.id, periodCell(h, values.get(h.id)!, p, todayStr), () => setEditor({ habitId: h.id, period: p }), `${h.name}, ${p.label}`)
                                ) : renderCell(h.id, periodCell(h, values.get(h.id)!, p, todayStr)))}
                            </tr>
                        ))}
                    </tbody>
                    {periods.length > 1 && (
                        <tfoot>
                            <tr>
                                <th scope="row" className={cn('sticky left-0 z-10 px-3 py-1.5 text-left', BORDER, HEAD)}>Total</th>
                                {columns.map(h => renderCell(h.id, view === 'day' && isSessionHabit(h)
                                    ? sessionTotal(h, values.get(h.id)!, periods[0].from, periods[periods.length - 1].to)
                                    : periodCell(h, values.get(h.id)!, { from: periods[0].from, to: periods[periods.length - 1].to }, todayStr)))}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>}

            {editor && editorHabit && (
                <PeriodEditor
                    habit={editorHabit}
                    period={editor.period}
                    values={values.get(editorHabit.id)!}
                    today={todayStr}
                    onSave={(date, v) => toggleHabitCompletion(editorHabit.id, date, v)}
                    onClose={() => setEditor(null)}
                />
            )}

            <p className="text-xs text-slate-500">
                {view === 'day'
                    ? 'Tocá una celda para cambiarla. Verde: cumplido, sin recaídas o dentro del límite. Amarillo: mínimo viable. Rojo: no cumplido o recaída. Gris: hoy, pendiente. En blanco: día libre, no laborable o el hábito todavía no existía.'
                    : 'Hábitos: días cumplidos sobre días que tocaban; verde desde 80%, amarillo desde 50%, rojo por debajo. Los hábitos semanales y mensuales se editan tocando su celda. Los que tienen límite de tiempo: días dentro del límite sobre días registrados. Otros malos hábitos: recaídas; verde si no hubo, amarillo con 80% o más de días limpios.'}
            </p>
        </div>
    );
};

export default HabitTable;

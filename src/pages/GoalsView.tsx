import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { differenceInCalendarDays, differenceInCalendarMonths, eachDayOfInterval, format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
    Check, ChevronLeft, ChevronRight, Hash, ListChecks, Pencil, Plus, Scroll, Target, Trash2, TrendingUp, Trophy, X,
} from 'lucide-react';
import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { api } from '../api/client';
import { todayStr, useGame } from '../context/GameContext';
import { useHabits } from '../context/HabitContext';
import { ATTRIBUTES, ATTRIBUTE_KEYS, average, goalEnd, isActiveOn, isDuration, isWeight, yearElapsed } from '../game/rules';
import type { Attribute, Goal, GoalMetric, GoalMetricInput, GoalMetricKind, HabitMetricMode } from '../types/game';
import type { Habit } from '../types';
import { parseLocalDate } from '../utils/dateHelpers';
import { cn } from '../utils/cn';

const fmtNum = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const pctText = (p: number) => `${Math.floor(p * 100)}%`;
const inputCls = "w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent text-sm";

// Nov–Dec already plan the next year
const defaultYear = () => {
    const now = new Date();
    return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
};

type GoalResult = { goal: Goal | null; game: Parameters<ReturnType<typeof useGame>['applyGame']>[0] };

// --- Progress ---

const GoalProgress: React.FC<{ progress: number; className?: string }> = ({ progress, className }) => (
    <div className={cn("h-1.5 w-full bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden", className)}>
        <div
            className={cn("h-full rounded-full transition-all duration-700",
                progress >= 1 ? "bg-emerald-500" : "bg-indigo-500")}
            style={{ width: `${Math.min(100, progress * 100)}%` }}
        />
    </div>
);

/** Circular progress with the percentage inside. */
const ProgressRing: React.FC<{ progress: number; size?: number }> = ({ progress, size = 56 }) => {
    const stroke = 5;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const done = progress >= 1;
    return (
        <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
            <svg width={size} height={size} className="-rotate-90">
                <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" className="stroke-slate-100 dark:stroke-zinc-800" />
                <circle
                    cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round"
                    strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, progress))}
                    className={cn("transition-all duration-700", done ? "stroke-emerald-500" : "stroke-indigo-500")}
                />
            </svg>
            <span className={cn("absolute inset-0 flex items-center justify-center text-sm font-black",
                done ? "text-emerald-600" : "text-slate-800 dark:text-slate-100")}>
                {done ? <Trophy size={18} /> : pctText(progress)}
            </span>
        </div>
    );
};

/** On-track hint, only while the goal's year is running. */
const PaceBadge: React.FC<{ goal: Goal }> = ({ goal }) => {
    const now = new Date();
    if (goal.year !== now.getFullYear() || goal.progress >= 1) return null;
    const expected = yearElapsed(goal.year, now, goalEnd(goal));
    if (expected >= 1) return null;
    const gap = goal.progress - expected;
    const ok = gap >= -0.05;
    return (
        <span
            title={`Pasó el ${pctText(expected)} del ${goal.deadline ? 'tiempo hasta la fecha límite' : 'año'}`}
            className={cn("text-xs font-semibold", ok ? "text-emerald-600 dark:text-emerald-400" : "text-orange-600 dark:text-orange-400")}
        >
            {ok ? (gap > 0.05 ? '● Adelantado' : '● En ritmo') : `● Atrasado ${Math.round(-gap * 100)} pts`}
        </span>
    );
};

/** Durations are totalled in minutes. */
const unitName = (unit?: string | null) => (isDuration(unit) ? 'minutos' : unit);

/** Days that still count for a goal, from today (or January 1st) to its last day. */
function goalWindow(goal: Goal, now = new Date()) {
    const start = new Date(goal.year, 0, 1);
    return { from: now < start ? start : now, to: parseLocalDate(goalEnd(goal)) };
}

/** How many times a habit can still be done in time, at its own frequency. */
function timesLeft(habit: Habit, goal: Goal) {
    const { from, to } = goalWindow(goal);
    const days = differenceInCalendarDays(to, from) + 1;
    if (days < 1) return 0;
    const times = habit.goal || 1;
    if (habit.frequency === 'weekly') return Math.ceil((days / 7) * times);
    if (habit.frequency === 'monthly') return (differenceInCalendarMonths(to, from) + 1) * times;
    return eachDayOfInterval({ start: from, end: to }).filter(d => isActiveOn(habit, format(d, 'yyyy-MM-dd'))).length;
}

/** Leaves some room for bad weeks, travel or illness. */
const REALISTIC = 0.85;

/** What it takes from now on to reach a numeric target by the goal's deadline or the end of its year. */
function neededPace(metric: GoalMetric, goal: Goal) {
    if (metric.kind !== 'habit' || metric.habitMode === 'latest' || metric.targetValue == null) return null;
    const remaining = metric.targetValue - metric.current;
    if (remaining <= 0) return null;
    const now = new Date();
    const { from, to } = goalWindow(goal, now);
    const daysLeft = differenceInCalendarDays(to, from) + 1;
    if (daysLeft < 1) return null;
    if (metric.habitMode === 'days') {
        const perWeek = Math.min(7, (remaining / daysLeft) * 7);
        return `≈ ${fmtNum(perWeek)} días por semana`;
    }
    const perDay = remaining / daysLeft;
    return `≈ ${fmtNum(perDay)} ${metric.unit ?? ''} por día`;
}

// --- Goal form ---

interface GoalFormProps {
    initial?: Goal;
    year: number;
    onSubmit: (data: Partial<Goal>) => Promise<void>;
    onCancel: () => void;
}

const GoalForm: React.FC<GoalFormProps> = ({ initial, year, onSubmit, onCancel }) => {
    const [title, setTitle] = useState(initial?.title ?? '');
    const [description, setDescription] = useState(initial?.description ?? '');
    const [attributes, setAttributes] = useState<Attribute[]>(initial?.attributes ?? []);
    const toggleVirtue = (key: Attribute) =>
        setAttributes(prev => (prev.includes(key) ? prev.filter(a => a !== key) : [...prev, key]));
    const [goalYear, setGoalYear] = useState(initial?.year ?? year);
    const [deadline, setDeadline] = useState(initial?.deadline ?? '');
    const [saving, setSaving] = useState(false);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return;
        setSaving(true);
        try {
            await onSubmit({ title: title.trim(), description: description.trim() || null, attributes, year: deadline ? Number(deadline.slice(0, 4)) : goalYear, deadline: deadline || null });
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit} className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">{initial ? 'Editar objetivo' : 'Nuevo objetivo'}</h3>
                <button type="button" onClick={onCancel} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800">
                    <X size={18} />
                </button>
            </div>
            <input
                autoFocus
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="ej. Leer 24 libros, Correr una media maratón, Ahorrar USD 10.000…"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 dark:focus:ring-indigo-500/20 outline-none text-lg"
            />
            <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="¿Por qué es importante para vos? (opcional)"
                rows={2}
                className={inputCls}
            />
            <div className="flex flex-wrap items-end gap-4">
                <label className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    Año
                    <input type="number" value={deadline ? Number(deadline.slice(0, 4)) : goalYear} disabled={!!deadline} onChange={e => setGoalYear(parseInt(e.target.value) || year)}
                        className="mt-1 block w-24 px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent font-normal disabled:opacity-60" />
                </label>
                <label className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    Fecha límite <span className="font-normal text-slate-500">(opcional)</span>
                    <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)}
                        className="mt-1 block px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent font-normal" />
                </label>
                <div className="flex-1 min-w-[14rem]">
                    <span className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Virtudes <span className="font-normal text-slate-400">(podés elegir varias)</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                        {ATTRIBUTE_KEYS.map(key => (
                            <button key={key} type="button" onClick={() => toggleVirtue(key)}
                                className={cn("px-2.5 py-1 rounded-full border text-xs font-bold transition-all",
                                    attributes.includes(key) ? "border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300" : "border-slate-200 dark:border-zinc-700 text-slate-500")}>
                                {ATTRIBUTES[key].icon} {ATTRIBUTES[key].label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
            <button type="submit" disabled={!title.trim() || saving}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold transition-colors flex items-center justify-center gap-2">
                <Check size={18} /> {initial ? 'Guardar cambios' : 'Crear objetivo'}
            </button>
        </form>
    );
};

// --- Metric form ---

const KIND_TABS: { kind: GoalMetricKind; label: string; icon: React.ReactNode; hint: string }[] = [
    { kind: 'habit', label: 'Hábito', icon: <TrendingUp size={14} />, hint: 'Se calcula sola con tus registros del año.' },
    { kind: 'manual', label: 'Número', icon: <Hash size={14} />, hint: 'Cargás el valor cada tanto (peso, ahorro, libros…).' },
    { kind: 'checklist', label: 'Hitos', icon: <ListChecks size={14} />, hint: 'Pasos concretos que vas tildando.' },
];

interface MetricFormProps {
    initialKind?: GoalMetricKind;
    onSubmit: (data: GoalMetricInput) => Promise<void>;
    onCancel: () => void;
}

const MetricForm: React.FC<MetricFormProps> = ({ initialKind = 'habit', onSubmit, onCancel }) => {
    const { habits } = useHabits();
    const goodHabits = habits.filter(h => !h.archived && h.kind !== 'bad');
    const [kind, setKind] = useState<GoalMetricKind>(initialKind);
    const [label, setLabel] = useState('');
    const [habitId, setHabitId] = useState(goodHabits[0]?.id ?? '');
    const [habitMode, setHabitMode] = useState<HabitMetricMode>('days');
    const [startValue, setStartValue] = useState('');
    const [targetValue, setTargetValue] = useState('');
    const [unit, setUnit] = useState('');
    const [milestones, setMilestones] = useState('');
    const [saving, setSaving] = useState(false);

    const habit = goodHabits.find(h => h.id === habitId);
    const numericHabit = habit && habit.metricType !== 'boolean';
    const weight = isWeight(habit?.unit);
    const mode: HabitMetricMode = !numericHabit || habitMode === 'days' ? 'days' : weight ? 'latest' : 'sum';
    const habitUnit = mode === 'latest' ? 'kg' : mode === 'days' ? 'días' : unitName(habit?.unit) || 'unidades';

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            if (kind === 'habit') {
                await onSubmit({
                    kind, habitId, habitMode: mode, targetValue: Number(targetValue), unit: habitUnit,
                    label: label.trim() || (habit ? `${habit.name} · ${mode === 'latest' ? 'último registro' : mode === 'days' ? 'días cumplidos' : `total de ${habitUnit}`}` : ''),
                });
            } else if (kind === 'manual') {
                await onSubmit({ kind, label: label.trim(), unit: unit.trim() || null, startValue: Number(startValue || 0), targetValue: Number(targetValue) });
            } else {
                await onSubmit({ kind, label: label.trim() || 'Hitos', milestones: milestones.split('\n').map(s => s.trim()).filter(Boolean) });
            }
        } finally {
            setSaving(false);
        }
    };

    const valid = kind === 'habit' ? !!habitId && Number(targetValue) > 0
        : kind === 'manual' ? !!label.trim() && targetValue !== '' && !isNaN(Number(targetValue))
            : true;

    return (
        <form onSubmit={submit} className="rounded-xl bg-slate-50 dark:bg-zinc-800/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
                <div className="flex gap-1 p-1 bg-white dark:bg-zinc-900 rounded-lg border border-slate-200 dark:border-zinc-800">
                    {KIND_TABS.map(t => (
                        <button key={t.kind} type="button" onClick={() => setKind(t.kind)}
                            className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all",
                                kind === t.kind ? "bg-indigo-600 text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")}>
                            {t.icon} {t.label}
                        </button>
                    ))}
                </div>
                <button type="button" onClick={onCancel} className="p-1 text-slate-400 hover:text-slate-600"><X size={16} /></button>
            </div>
            <p className="text-xs text-slate-500">{KIND_TABS.find(t => t.kind === kind)!.hint}</p>

            {kind === 'habit' && (goodHabits.length === 0 ? (
                <p className="text-sm text-slate-500">Primero creá un hábito.</p>
            ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Hábito
                        <select value={habitId} onChange={e => setHabitId(e.target.value)} className={cn(inputCls, "mt-1 font-normal")}>
                            {goodHabits.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                        </select>
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Qué contar
                        <select value={mode} onChange={e => setHabitMode(e.target.value as HabitMetricMode)} disabled={!numericHabit}
                            className={cn(inputCls, "mt-1 font-normal")}>
                            <option value="days">Días cumplidos</option>
                            {weight && <option value="latest">Último peso</option>}
                            {numericHabit && !weight && <option value="sum">Total de {unitName(habit?.unit) || 'unidades'}</option>}
                        </select>
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Meta ({habitUnit})
                        <input type="number" min="1" step="any" value={targetValue} onChange={e => setTargetValue(e.target.value)}
                            placeholder={mode === 'latest' ? 'ej. 72' : mode === 'days' ? 'ej. 250' : 'ej. 6000'} className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Nombre (opcional)
                        <input value={label} onChange={e => setLabel(e.target.value)} placeholder={habit?.name} className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    {mode === 'sum' && /min/i.test(unitName(habit?.unit) ?? '') && Number(targetValue) > 0 && (
                        <p className="sm:col-span-2 text-xs text-slate-500">≈ {fmtNum(Number(targetValue) / 60)} horas en el año · {fmtNum(Number(targetValue) / 365)} min por día</p>
                    )}
                </div>
            ))}

            {kind === 'manual' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <label className="col-span-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                        Qué medís
                        <input value={label} onChange={e => setLabel(e.target.value)} placeholder="ej. Peso, Ahorro, Libros leídos" className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Unidad
                        <input value={unit} onChange={e => setUnit(e.target.value)} placeholder="kg, USD…" className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    <div />
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Valor inicial
                        <input type="number" step="any" value={startValue} onChange={e => setStartValue(e.target.value)} placeholder="0" className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Meta
                        <input type="number" step="any" value={targetValue} onChange={e => setTargetValue(e.target.value)} placeholder="ej. 78" className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    <p className="col-span-2 self-end text-xs text-slate-400 pb-2">Si la meta es menor al inicio (ej. bajar de peso), cuenta al revés.</p>
                </div>
            )}

            {kind === 'checklist' && (
                <div className="space-y-3">
                    <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Nombre (ej. Plan de estudio)" className={inputCls} />
                    <textarea value={milestones} onChange={e => setMilestones(e.target.value)} rows={4}
                        placeholder={'Un hito por línea:\nInscribirme al curso\nTerminar módulo 1\nRendir el examen'} className={inputCls} />
                </div>
            )}

            <button type="submit" disabled={!valid || saving}
                className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold">
                Agregar métrica
            </button>
        </form>
    );
};

// --- Metric rows ---

interface MetricViewProps {
    metric: GoalMetric;
    goal: Goal;
    run: (fn: () => Promise<GoalResult>) => void;
}

const MetricView: React.FC<MetricViewProps> = ({ metric, goal, run }) => {
    const [target, setTarget] = useState<string | null>(null);
    const { habits } = useHabits();
    const [value, setValue] = useState('');
    const [date, setDate] = useState(todayStr());
    const [newMilestone, setNewMilestone] = useState('');
    const [showHistory, setShowHistory] = useState(false);
    const today = todayStr();

    const remove = () => {
        if (!confirm(`¿Eliminar la métrica "${metric.label}"?`)) return;
        run(() => api.goals.deleteMetric(metric.id, today));
    };

    const habit = metric.habitId ? habits.find(h => h.id === metric.habitId) : undefined;
    const saveTarget = (n: number) => {
        setTarget(null);
        if (n !== metric.targetValue) run(() => api.goals.updateMetric(metric.id, { targetValue: n }, today));
    };
    const validTarget = target !== null && target !== '' && !isNaN(Number(target)) && (metric.kind !== 'habit' || Number(target) > 0);
    const left = habit && metric.kind === 'habit' && metric.habitMode === 'days' ? timesLeft(habit, goal) : null;
    const missing = (metric.targetValue ?? 0) - metric.current;
    const suggested = left !== null && left > 0 && missing > left ? metric.current + Math.max(1, Math.round(left * REALISTIC)) : null;
    const pace = neededPace(metric, goal);
    const icon = metric.kind === 'habit' ? <TrendingUp size={14} /> : metric.kind === 'manual' ? <Hash size={14} /> : <ListChecks size={14} />;

    let detail: React.ReactNode;
    if (metric.kind === 'checklist') {
        detail = `${metric.current} de ${metric.milestones.length} hitos`;
    } else if (metric.habitMode === 'latest') {
        detail = metric.checkins.length ? <>{fmtNum(metric.current)} kg · meta {fmtNum(metric.targetValue ?? 0)}</> : <>Sin registros · meta {fmtNum(metric.targetValue ?? 0)} kg</>;
    } else {
        detail = <>{fmtNum(metric.current)} / {fmtNum(metric.targetValue ?? 0)} {metric.unit}</>;
        if (metric.kind === 'habit' && metric.habitMode === 'sum' && /min/i.test(metric.unit ?? '')) {
            detail = <>{detail} <span className="text-slate-400">(≈ {fmtNum(metric.current / 60)} h)</span></>;
        }
    }

    const chartData = useMemo(() => (
        metric.kind === 'manual'
            ? [{ date: null as string | null, value: metric.startValue }, ...metric.checkins.map(c => ({ date: c.date as string | null, value: c.value }))]
            : metric.habitMode === 'latest' ? metric.checkins.map(c => ({ date: c.date as string | null, value: c.value }))
                : []
    ), [metric, goal.year]);

    const chart = chartData.length >= 2 && (
        <div className="h-20 -mx-1">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                    <YAxis hide domain={['auto', 'auto']} />
                    {metric.targetValue != null && <ReferenceLine y={metric.targetValue} stroke="#f59e0b" strokeDasharray="4 3" />}
                    <Tooltip
                        formatter={(v) => [`${fmtNum(Number(v))} ${metric.unit ?? ''}`, metric.label]}
                        labelFormatter={(_, p) => {
                            const d = p?.[0]?.payload?.date as string | null | undefined;
                            return d ? format(parseLocalDate(d), "d 'de' MMM", { locale: es }) : 'Inicio';
                        }}
                    />
                    <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
                </LineChart>
            </ResponsiveContainer>
        </div>
    );

    return (
        <div className="group/metric py-3 first:pt-0">
            <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 min-w-0">
                    <span className="text-indigo-500 flex-shrink-0">{icon}</span>
                    <span className="truncate">{metric.label}</span>
                    {metric.kind === 'habit' && !metric.habitId && <span className="text-xs font-normal text-red-400">(hábito eliminado)</span>}
                </span>
                <span className="flex items-center gap-2 flex-shrink-0">
                    {target === null ? <span className="text-xs text-slate-500 tabular-nums">{detail}</span> : (
                        <form className="flex items-center gap-1.5 text-xs text-slate-500" onSubmit={e => { e.preventDefault(); if (validTarget) saveTarget(Number(target)); }}>
                            Meta
                            <input autoFocus type="number" step="any" value={target} aria-label={`Meta de ${metric.label}`} onChange={e => setTarget(e.target.value)}
                                onKeyDown={e => e.key === 'Escape' && setTarget(null)}
                                className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-zinc-600 bg-transparent text-slate-900 dark:text-white" />
                            <button type="submit" disabled={!validTarget} aria-label="Guardar meta" className="p-1 text-indigo-600 disabled:opacity-40"><Check size={15} /></button>
                            <button type="button" onClick={() => setTarget(null)} aria-label="Cancelar" className="p-1 text-slate-500"><X size={15} /></button>
                        </form>
                    )}
                    {metric.kind !== 'checklist' && target === null && (
                        <button onClick={() => setTarget(String(metric.targetValue ?? ''))} className="opacity-0 group-hover/metric:opacity-100 focus-visible:opacity-100 touch:opacity-100 p-0.5 text-slate-400 hover:text-indigo-600" title="Cambiar la meta" aria-label={`Cambiar la meta de ${metric.label}`}>
                            <Pencil size={13} />
                        </button>
                    )}
                    <button onClick={remove} className="opacity-0 group-hover/metric:opacity-100 touch:opacity-100 p-0.5 text-slate-300 hover:text-red-500" title="Eliminar métrica">
                        <Trash2 size={13} />
                    </button>
                </span>
            </div>
            <GoalProgress progress={metric.progress} />

            {metric.kind === 'habit' && habit && (
                <p className="mt-1.5 text-[11px] text-slate-400">
                    Se actualiza con <Link to={`/habits/${habit.id}`} className="underline hover:text-indigo-500">{habit.name}</Link>
                    {pace && suggested === null && <> · para llegar: <b className="font-semibold text-slate-500 dark:text-slate-400">{pace}</b></>}
                </p>
            )}
            {suggested !== null && (
                <p className="mt-1.5 text-xs text-orange-700 dark:text-orange-400">
                    No llegás: hasta el {format(parseLocalDate(goalEnd(goal)), "d 'de' MMMM", { locale: es })} entran unas {left} más, al ritmo del hábito.{' '}
                    <button onClick={() => saveTarget(suggested)} className="font-bold underline">Bajar la meta a {suggested}</button>
                </p>
            )}

            {metric.habitMode === 'latest' && chart}

            {metric.kind === 'manual' && (
                <div className="mt-2 space-y-2">
                    {chart}
                    <form
                        className="flex flex-wrap items-center gap-2"
                        onSubmit={e => {
                            e.preventDefault();
                            if (value === '' || isNaN(Number(value))) return;
                            const v = Number(value);
                            setValue('');
                            run(() => api.goals.checkin(metric.id, v, date, today));
                        }}
                    >
                        <input type="number" step="any" value={value} onChange={e => setValue(e.target.value)}
                            placeholder={`Valor actual${metric.unit ? ` (${metric.unit})` : ''}`}
                            className="flex-1 min-w-[8rem] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent text-sm" />
                        <input type="date" value={date} max={today} onChange={e => setDate(e.target.value || today)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent text-sm" />
                        <button type="submit" disabled={value === ''}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 disabled:opacity-40 text-white text-sm font-bold">
                            Registrar
                        </button>
                    </form>
                    {metric.checkins.length > 0 && (
                        <div>
                            <button onClick={() => setShowHistory(s => !s)} className="text-[11px] font-bold text-slate-400 hover:text-slate-600">
                                {showHistory ? 'Ocultar' : 'Ver'} registros ({metric.checkins.length})
                            </button>
                            {showHistory && (
                                <ul className="mt-1 space-y-0.5">
                                    {[...metric.checkins].reverse().map(c => (
                                        <li key={c.id} className="flex items-center justify-between text-xs text-slate-500 group/ci">
                                            <span>{format(parseLocalDate(c.date), "d 'de' MMM yyyy", { locale: es })}</span>
                                            <span className="flex items-center gap-2">
                                                <b className="text-slate-700 dark:text-slate-300">{fmtNum(c.value)} {metric.unit}</b>
                                                <button onClick={() => run(() => api.goals.deleteCheckin(c.id, today))}
                                                    className="opacity-0 group-hover/ci:opacity-100 touch:opacity-100 text-slate-300 hover:text-red-500" title="Borrar registro">
                                                    <X size={12} />
                                                </button>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}

            {metric.kind === 'checklist' && (
                <div className="mt-2 space-y-1.5">
                    {metric.milestones.map(s => (
                        <div key={s.id} className="flex items-center gap-2 group/step">
                            <button
                                onClick={() => run(() => api.goals.toggleMilestone(s.id, today))}
                                className={cn("w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-colors",
                                    s.done ? "bg-emerald-500 border-emerald-500 text-white" : "border-slate-300 dark:border-zinc-600 hover:border-indigo-400")}
                            >
                                {s.done && <Check size={12} strokeWidth={3} />}
                            </button>
                            <span className={cn("text-sm flex-1", s.done ? "text-slate-400 line-through" : "text-slate-700 dark:text-slate-300")}>{s.title}</span>
                            {s.doneAt && <span className="text-[11px] text-slate-400">{format(parseLocalDate(s.doneAt), 'd/M')}</span>}
                            <button onClick={() => run(() => api.goals.deleteMilestone(s.id, today))}
                                className="opacity-0 group-hover/step:opacity-100 touch:opacity-100 p-0.5 text-slate-300 hover:text-red-500"><X size={14} /></button>
                        </div>
                    ))}
                    <form className="flex items-center gap-2 pt-1" onSubmit={e => {
                        e.preventDefault();
                        const t = newMilestone.trim();
                        if (!t) return;
                        setNewMilestone('');
                        run(() => api.goals.addMilestone(metric.id, t, today));
                    }}>
                        <Plus size={16} className="text-slate-300" />
                        <input value={newMilestone} onChange={e => setNewMilestone(e.target.value)} placeholder="Agregar hito"
                            className="flex-1 text-sm bg-transparent outline-none placeholder:text-slate-300 dark:placeholder:text-zinc-600 py-1" />
                    </form>
                </div>
            )}
        </div>
    );
};

// --- Goal card ---

const MEASURE_OPTIONS: { kind: GoalMetricKind; icon: React.ReactNode; title: string; example: string }[] = [
    { kind: 'habit', icon: <TrendingUp size={16} />, title: 'Con un hábito', example: 'Días que comés saludable' },
    { kind: 'manual', icon: <Hash size={16} />, title: 'Con un número', example: 'Peso, % de grasa, tiempo' },
    { kind: 'checklist', icon: <ListChecks size={16} />, title: 'Con hitos', example: 'Inscribirme, correr 21 km…' },
];

interface GoalCardProps {
    goal: Goal;
    onChange: (goal: Goal) => void;
    onRemove: (id: string) => void;
    onEdit: (goal: Goal) => void;
}

const GoalCard: React.FC<GoalCardProps> = ({ goal, onChange, onRemove, onEdit }) => {
    const { applyGame, notify } = useGame();
    const [busy, setBusy] = useState(false);
    const [addingKind, setAddingKind] = useState<GoalMetricKind | null>(null);
    const virtues = goal.attributes.map(a => ATTRIBUTES[a]);
    const questsDone = goal.quests.filter(q => q.status === 'done').length;
    const isEmpty = goal.metrics.length === 0 && goal.quests.length === 0;

    const run = async (fn: () => Promise<GoalResult>) => {
        setBusy(true);
        try {
            const { goal: g, game } = await fn();
            applyGame(game);
            if (g) onChange(g);
            else onRemove(goal.id);
        } catch (err) {
            notify(err instanceof Error ? err.message : 'Algo salió mal');
        } finally {
            setBusy(false);
        }
    };

    const remove = () => {
        if (!confirm(`¿Eliminar el objetivo "${goal.title}"?`)) return;
        run(() => api.goals.delete(goal.id));
    };

    return (
        <div className={cn(
            "bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-sm group transition-opacity",
            busy && "opacity-60 pointer-events-none"
        )}>
            {/* Header */}
            <div className="flex items-start gap-4 p-5">
                <ProgressRing progress={goal.progress} />
                <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-lg leading-snug text-slate-900 dark:text-slate-100">{goal.title}</h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                        {virtues.map(v => <span key={v.label} className="text-xs text-slate-500" title={v.hint}>{v.icon} {v.label}</span>)}
                        {goal.deadline && (
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                📅 {format(parseLocalDate(goal.deadline), "d 'de' MMMM", { locale: es })}
                                {goal.deadline >= todayStr() && ` · faltan ${differenceInCalendarDays(parseLocalDate(goal.deadline), new Date())} días`}
                            </span>
                        )}
                        <PaceBadge goal={goal} />
                    </div>
                    {goal.description && <p className="text-sm text-slate-500 mt-2 whitespace-pre-line">{goal.description}</p>}
                </div>
                <div className="flex items-center -mr-2 -mt-1 opacity-0 group-hover:opacity-100 touch:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button onClick={() => onEdit(goal)} className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg" title="Editar">
                        <Pencil size={15} />
                    </button>
                    <button onClick={remove} className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg" title="Eliminar">
                        <Trash2 size={15} />
                    </button>
                </div>
            </div>

            {/* Body */}
            <div className="border-t border-slate-100 dark:border-zinc-800 px-5 py-4">
                {isEmpty && !addingKind ? (
                    <div>
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">¿Cómo vas a medir este objetivo?</p>
                        <div className="space-y-1.5">
                            {MEASURE_OPTIONS.map(o => (
                                <button key={o.kind} onClick={() => setAddingKind(o.kind)}
                                    className="w-full flex items-center gap-3 text-left rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/5 px-3 py-2 transition-colors">
                                    <span className="text-indigo-500 flex-shrink-0">{o.icon}</span>
                                    <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{o.title}</span>
                                    <span className="text-xs text-slate-400 truncate">{o.example}</span>
                                    <Plus size={14} className="ml-auto text-slate-300 flex-shrink-0" />
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {goal.metrics.map(m => <MetricView key={m.id} metric={m} goal={goal} run={run} />)}

                        {goal.quests.length > 0 && (
                            <div className="py-3 first:pt-0">
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <span className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                        <Scroll size={14} className="text-indigo-500" /> Misiones
                                    </span>
                                    <span className="text-xs text-slate-500 tabular-nums">{questsDone} / {goal.quests.length}</span>
                                </div>
                                <GoalProgress progress={questsDone / goal.quests.length} />
                                <ul className="mt-2 space-y-0.5">
                                    {goal.quests.map(q => (
                                        <li key={q.id} className={cn("text-xs", q.status === 'done' ? "text-slate-400 line-through" : "text-slate-600 dark:text-slate-300")}>
                                            {q.status === 'done' ? '✓' : '•'} {q.title}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {addingKind && (
                            <div className="py-3 first:pt-0">
                                <MetricForm
                                    initialKind={addingKind}
                                    onCancel={() => setAddingKind(null)}
                                    onSubmit={async (data) => {
                                        await run(() => api.goals.addMetric(goal.id, data, todayStr()));
                                        setAddingKind(null);
                                    }}
                                />
                            </div>
                        )}
                    </div>
                )}

                {!isEmpty && !addingKind && (
                    <div className="flex flex-wrap items-center gap-4 pt-3">
                        <button onClick={() => setAddingKind('habit')} className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-indigo-600">
                            <Plus size={14} /> Agregar métrica
                        </button>
                        <Link to="/misiones" className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-indigo-600"
                            title="Al crear o editar una misión, elegí este objetivo">
                            <Scroll size={13} /> Vincular misión
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
};

// --- Page ---

const GoalsView: React.FC = () => {
    const { notify, applyGame } = useGame();
    const [goals, setGoals] = useState<Goal[]>([]);
    const [loading, setLoading] = useState(true);
    const [year, setYear] = useState(defaultYear);
    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState<Goal | null>(null);

    useEffect(() => {
        api.goals.list()
            .then(setGoals)
            .catch(() => notify('No se pudieron cargar los objetivos'))
            .finally(() => setLoading(false));
    }, [notify]);

    const replace = (g: Goal) => setGoals(prev => prev.some(x => x.id === g.id) ? prev.map(x => x.id === g.id ? g : x) : [...prev, g]);
    const remove = (id: string) => setGoals(prev => prev.filter(x => x.id !== id));

    const create = async (data: Partial<Goal>) => {
        try {
            const { goal, game } = await api.goals.create(data, todayStr());
            applyGame(game);
            if (goal) {
                replace(goal);
                setYear(goal.year);
            }
            setShowForm(false);
        } catch (err) {
            notify(err instanceof Error ? err.message : 'No se pudo crear el objetivo');
        }
    };

    const update = async (data: Partial<Goal>) => {
        if (!editing) return;
        try {
            const { goal, game } = await api.goals.update(editing.id, data, todayStr());
            applyGame(game);
            if (goal) replace(goal);
            setEditing(null);
        } catch (err) {
            notify(err instanceof Error ? err.message : 'No se pudo guardar');
        }
    };

    const yearGoals = goals.filter(g => g.year === year);
    const yearProgress = average(yearGoals.map(g => g.progress));
    const completed = yearGoals.filter(g => g.progress >= 1).length;
    const isCurrent = year === new Date().getFullYear();
    const isFuture = year > new Date().getFullYear();
    const daysToStart = Math.max(0, Math.ceil((new Date(year, 0, 1).getTime() - Date.now()) / 86400000));

    return (
        <div className="p-4 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
                        Objetivos
                        <span className="flex items-center text-2xl text-indigo-600 dark:text-indigo-400">
                            <button onClick={() => setYear(y => y - 1)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" title="Año anterior">
                                <ChevronLeft size={22} />
                            </button>
                            {year}
                            <button onClick={() => setYear(y => y + 1)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" title="Año siguiente">
                                <ChevronRight size={22} />
                            </button>
                        </span>
                    </h2>
                    <p className="text-slate-500 mt-1">Qué querés lograr en el año y cómo lo vas a medir.</p>
                </div>
                {!showForm && !editing && (
                    <button onClick={() => setShowForm(true)}
                        className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg font-medium transition-all active:scale-95">
                        <Plus size={20} /> Nuevo objetivo
                    </button>
                )}
            </div>

            {yearGoals.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-500">
                    <span><b className="text-slate-900 dark:text-white text-base">{pctText(yearProgress)}</b> de avance general</span>
                    <span><b className="text-slate-900 dark:text-white text-base">{completed}/{yearGoals.length}</b> cumplidos</span>
                    {isCurrent && <span>Pasó el <b className="text-slate-900 dark:text-white text-base">{pctText(yearElapsed(year, new Date()))}</b> del año</span>}
                    {isFuture && <span>Arranca en <b className="text-slate-900 dark:text-white text-base">{daysToStart}</b> días: los hábitos cuentan desde el 1/1</span>}
                </div>
            )}

            {showForm && <GoalForm year={year} onSubmit={create} onCancel={() => setShowForm(false)} />}

            {loading ? (
                <div className="grid lg:grid-cols-2 gap-4">
                    {[0, 1].map(i => <div key={i} className="h-56 rounded-2xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />)}
                </div>
            ) : yearGoals.length === 0 && !showForm ? (
                <div className="text-center py-16 bg-white dark:bg-zinc-900 rounded-3xl border border-dashed border-slate-300 dark:border-zinc-700">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-violet-50 dark:bg-violet-500/10 text-violet-500 mb-4">
                        <Target size={30} />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Sin objetivos para {year}</h3>
                    <p className="text-slate-500 max-w-sm mx-auto mt-2">
                        Definí qué querés lograr y cómo lo vas a medir: con un hábito, un número o hitos.
                    </p>
                    {!showForm && (
                        <button onClick={() => setShowForm(true)} className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-indigo-600 hover:underline">
                            <Plus size={16} /> Crear el primero
                        </button>
                    )}
                </div>
            ) : (
                <div className="grid lg:grid-cols-2 gap-4 items-start">
                    {yearGoals.map(g => editing?.id === g.id ? (
                        <GoalForm key={g.id} initial={editing} year={year} onSubmit={update} onCancel={() => setEditing(null)} />
                    ) : (
                        <GoalCard key={g.id} goal={g} onChange={replace} onRemove={remove}
                            onEdit={(x) => { setShowForm(false); setEditing(x); }} />
                    ))}
                </div>
            )}
        </div>
    );
};

export default GoalsView;

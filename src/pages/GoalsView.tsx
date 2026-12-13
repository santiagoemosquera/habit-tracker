import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
    Check, ChevronLeft, ChevronRight, Hash, ListChecks, Pencil, Plus, Scroll, Target, Trash2, TrendingUp, Trophy, X,
} from 'lucide-react';
import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { api } from '../api/client';
import { todayStr, useGame } from '../context/GameContext';
import { useHabits } from '../context/HabitContext';
import { ATTRIBUTES, ATTRIBUTE_KEYS, GOAL_MILESTONES, toAttribute, average, goalMilestoneReward, yearElapsed } from '../game/rules';
import type { Attribute, Goal, GoalMetric, GoalMetricInput, GoalMetricKind, HabitMetricMode } from '../types/game';
import { parseLocalDate } from '../utils/dateHelpers';
import { cn } from '../utils/cn';
import DeltaChips from '../components/game/DeltaChips';

const fmtNum = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const pctText = (p: number) => `${Math.floor(p * 100)}%`;
const inputCls = "w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent text-sm";

// Nov–Dec already plan the next year
const defaultYear = () => {
    const now = new Date();
    return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
};

type GoalResult = { goal: Goal | null; game: Parameters<ReturnType<typeof useGame>['applyGame']>[0] };

// --- Progress bar with the 25/50/75/100% reward marks ---

const GoalProgress: React.FC<{ progress: number; big?: boolean }> = ({ progress, big }) => (
    <div className="relative">
        <div className={cn("w-full bg-slate-200 dark:bg-zinc-800 rounded-full overflow-hidden", big ? "h-3" : "h-2")}>
            <div
                className={cn("h-full rounded-full transition-all duration-700",
                    progress >= 1 ? "bg-gradient-to-r from-amber-400 to-orange-500" : "bg-gradient-to-r from-violet-500 to-indigo-500")}
                style={{ width: `${Math.min(100, progress * 100)}%` }}
            />
        </div>
        {big && GOAL_MILESTONES.slice(0, 3).map(m => (
            <span key={m.pct} className="absolute top-0 h-3 w-0.5 bg-white/80 dark:bg-zinc-900/80" style={{ left: `${m.pct}%` }} />
        ))}
    </div>
);

const MilestoneRewards: React.FC<{ progress: number }> = ({ progress }) => {
    const { player } = useGame();
    const mode = player?.mode ?? 'normal';
    return (
        <div className="grid grid-cols-4 gap-1.5 mt-2">
            {GOAL_MILESTONES.map(m => {
                const reached = progress * 100 >= m.pct;
                const r = goalMilestoneReward(m, mode);
                return (
                    <div
                        key={m.pct}
                        title={`Al ${m.pct}%: +${r.xp} XP +${r.gold} oro`}
                        className={cn("rounded-lg px-2 py-1 text-center text-[11px] font-bold border",
                            reached ? "border-amber-300 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300"
                                : "border-slate-200 dark:border-zinc-800 text-slate-400")}
                    >
                        {reached ? '✓ ' : ''}{m.pct === 100 ? '🏆 100%' : `${m.pct}%`}
                        <span className="block font-medium opacity-80">+{r.xp} XP · +{r.gold} 🪙</span>
                    </div>
                );
            })}
        </div>
    );
};

const PaceBadge: React.FC<{ goal: Goal }> = ({ goal }) => {
    const now = new Date();
    if (goal.year > now.getFullYear()) {
        return <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-zinc-800">Arranca el 1/1</span>;
    }
    if (goal.progress >= 1) {
        return <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">🏆 Cumplido</span>;
    }
    if (goal.year < now.getFullYear()) {
        return <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-zinc-800">Año cerrado</span>;
    }
    const expected = yearElapsed(goal.year, now);
    const gap = goal.progress - expected;
    const ok = gap >= -0.05;
    return (
        <span
            title={`Pasó el ${pctText(expected)} del año`}
            className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full",
                ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300")}
        >
            {ok ? (gap > 0.05 ? 'Adelantado' : 'En ritmo') : `Atrasado ${Math.round(-gap * 100)} pts`}
        </span>
    );
};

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
    const [attribute, setAttribute] = useState<Attribute | null>(toAttribute(initial?.attribute));
    const [goalYear, setGoalYear] = useState(initial?.year ?? year);
    const [saving, setSaving] = useState(false);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return;
        setSaving(true);
        try {
            await onSubmit({ title: title.trim(), description: description.trim() || null, attribute, year: goalYear });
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
                    <input type="number" value={goalYear} onChange={e => setGoalYear(parseInt(e.target.value) || year)}
                        className="mt-1 block w-24 px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent font-normal" />
                </label>
                <div className="flex-1 min-w-[14rem]">
                    <span className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Virtud</span>
                    <div className="flex flex-wrap gap-1.5">
                        {ATTRIBUTE_KEYS.map(key => (
                            <button key={key} type="button" onClick={() => setAttribute(a => a === key ? null : key)}
                                className={cn("px-2.5 py-1 rounded-full border text-xs font-bold transition-all",
                                    attribute === key ? "border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300" : "border-slate-200 dark:border-zinc-700 text-slate-500")}>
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
    onSubmit: (data: GoalMetricInput) => Promise<void>;
    onCancel: () => void;
}

const MetricForm: React.FC<MetricFormProps> = ({ onSubmit, onCancel }) => {
    const { habits } = useHabits();
    const goodHabits = habits.filter(h => !h.archived && h.kind !== 'bad');
    const [kind, setKind] = useState<GoalMetricKind>('habit');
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
    const mode: HabitMetricMode = numericHabit ? habitMode : 'days';
    const habitUnit = mode === 'days' ? 'días' : habit?.unit || 'unidades';

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            if (kind === 'habit') {
                await onSubmit({
                    kind, habitId, habitMode: mode, targetValue: Number(targetValue), unit: habitUnit,
                    label: label.trim() || (habit ? `${habit.name} · ${mode === 'days' ? 'días cumplidos' : `total de ${habitUnit}`}` : ''),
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
        <form onSubmit={submit} className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-500/5 p-4 space-y-3">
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
                            {numericHabit && <option value="sum">Total de {habit?.unit || 'unidades'}</option>}
                        </select>
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Meta del año ({habitUnit})
                        <input type="number" min="1" value={targetValue} onChange={e => setTargetValue(e.target.value)}
                            placeholder={mode === 'days' ? 'ej. 250' : 'ej. 6000'} className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Nombre (opcional)
                        <input value={label} onChange={e => setLabel(e.target.value)} placeholder={habit?.name} className={cn(inputCls, "mt-1 font-normal")} />
                    </label>
                    {mode === 'sum' && /min/i.test(habit?.unit ?? '') && Number(targetValue) > 0 && (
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
    year: number;
    run: (fn: () => Promise<GoalResult>) => void;
}

const MetricView: React.FC<MetricViewProps> = ({ metric, year, run }) => {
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
    const icon = metric.kind === 'habit' ? <TrendingUp size={14} /> : metric.kind === 'manual' ? <Hash size={14} /> : <ListChecks size={14} />;

    let detail: React.ReactNode;
    if (metric.kind === 'checklist') {
        detail = `${metric.current} de ${metric.milestones.length} hitos`;
    } else {
        detail = <>{fmtNum(metric.current)} / {fmtNum(metric.targetValue ?? 0)} {metric.unit}</>;
        if (metric.kind === 'habit' && metric.habitMode === 'sum' && /min/i.test(metric.unit ?? '')) {
            detail = <>{detail} <span className="text-slate-400">(≈ {fmtNum(metric.current / 60)} h)</span></>;
        }
    }

    const chartData = useMemo(() => (
        metric.kind === 'manual'
            ? [{ date: null as string | null, value: metric.startValue }, ...metric.checkins.map(c => ({ date: c.date as string | null, value: c.value }))]
            : []
    ), [metric, year]);

    return (
        <div className="group/metric rounded-xl border border-slate-100 dark:border-zinc-800 p-3">
            <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 min-w-0">
                    <span className="text-indigo-500 flex-shrink-0">{icon}</span>
                    <span className="truncate">{metric.label}</span>
                    {metric.kind === 'habit' && !habit && <span className="text-xs font-normal text-red-400">(hábito eliminado)</span>}
                </span>
                <span className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-xs text-slate-500">{detail}</span>
                    <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 w-9 text-right">{pctText(metric.progress)}</span>
                    <button onClick={remove} className="opacity-0 group-hover/metric:opacity-100 p-0.5 text-slate-300 hover:text-red-500" title="Eliminar métrica">
                        <Trash2 size={13} />
                    </button>
                </span>
            </div>
            <GoalProgress progress={metric.progress} />

            {metric.kind === 'habit' && habit && (
                <p className="mt-1.5 text-[11px] text-slate-400">
                    Automático: {metric.habitMode === 'days' ? 'días' : 'total registrado'} de <Link to={`/habits/${habit.id}`} className="underline hover:text-indigo-500">{habit.name}</Link> en {year}.
                </p>
            )}

            {metric.kind === 'manual' && (
                <div className="mt-2 space-y-2">
                    {chartData.length >= 2 && (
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
                    )}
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
                                                    className="opacity-0 group-hover/ci:opacity-100 text-slate-300 hover:text-red-500" title="Borrar registro">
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
                                className="opacity-0 group-hover/step:opacity-100 p-0.5 text-slate-300 hover:text-red-500"><X size={14} /></button>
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

interface GoalCardProps {
    goal: Goal;
    onChange: (goal: Goal) => void;
    onRemove: (id: string) => void;
    onEdit: (goal: Goal) => void;
}

const GoalCard: React.FC<GoalCardProps> = ({ goal, onChange, onRemove, onEdit }) => {
    const { applyGame, notify } = useGame();
    const [busy, setBusy] = useState(false);
    const [addingMetric, setAddingMetric] = useState(false);
    const attrKey = toAttribute(goal.attribute);
    const attr = attrKey ? ATTRIBUTES[attrKey] : null;
    const questsDone = goal.quests.filter(q => q.status === 'done').length;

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
        const note = goal.progress >= 1 ? 'Las recompensas ganadas se conservan.' : 'Se revierten las recompensas de avance ganadas.';
        if (!confirm(`¿Eliminar el objetivo "${goal.title}"? ${note}`)) return;
        run(() => api.goals.delete(goal.id));
    };

    return (
        <div className={cn(
            "bg-white dark:bg-zinc-900 rounded-2xl border p-5 shadow-sm group transition-opacity",
            goal.progress >= 1 ? "border-amber-300 dark:border-amber-500/40" : "border-slate-200 dark:border-zinc-800",
            busy && "opacity-60 pointer-events-none"
        )}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                        {attr && <span className="text-xs font-bold text-slate-500" title={attr.hint}>{attr.icon} {attr.label}</span>}
                        <PaceBadge goal={goal} />
                    </div>
                    <h3 className="font-bold text-xl text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        {goal.progress >= 1 && <Trophy size={18} className="text-amber-500" />}
                        {goal.title}
                    </h3>
                    {goal.description && <p className="text-sm text-slate-500 mt-1 whitespace-pre-line">{goal.description}</p>}
                </div>
                <div className="flex items-center gap-1">
                    <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mr-1">{pctText(goal.progress)}</span>
                    <button onClick={() => onEdit(goal)} className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg" title="Editar">
                        <Pencil size={14} />
                    </button>
                    <button onClick={remove} className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-red-500 rounded-lg" title="Eliminar">
                        <Trash2 size={14} />
                    </button>
                </div>
            </div>

            <div className="mt-3">
                <GoalProgress progress={goal.progress} big />
                <MilestoneRewards progress={goal.progress} />
            </div>

            <div className="mt-4 space-y-2">
                {goal.metrics.map(m => <MetricView key={m.id} metric={m} year={goal.year} run={run} />)}

                {goal.quests.length > 0 && (
                    <div className="rounded-xl border border-slate-100 dark:border-zinc-800 p-3">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                <Scroll size={14} className="text-indigo-500" /> Misiones
                            </span>
                            <span className="flex items-center gap-2">
                                <span className="text-xs text-slate-500">{questsDone} / {goal.quests.length}</span>
                                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 w-9 text-right">{pctText(questsDone / goal.quests.length)}</span>
                            </span>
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

                {goal.metrics.length === 0 && goal.quests.length === 0 && !addingMetric && (
                    <p className="text-sm text-slate-400 text-center py-2">Agregá una métrica para empezar a medir el avance.</p>
                )}

                {addingMetric ? (
                    <MetricForm
                        onCancel={() => setAddingMetric(false)}
                        onSubmit={async (data) => {
                            await run(() => api.goals.addMetric(goal.id, data, todayStr()));
                            setAddingMetric(false);
                        }}
                    />
                ) : (
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                        <button onClick={() => setAddingMetric(true)} className="flex items-center gap-1.5 text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
                            <Plus size={16} /> Métrica
                        </button>
                        <Link to="/misiones" className="flex items-center gap-1.5 text-sm font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            title="Al crear o editar una misión, elegí este objetivo">
                            <Scroll size={14} /> Vincular misión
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
                    <p className="text-slate-500 mt-1">Metas del año medidas con hábitos, números, hitos y misiones. Cada 25% de avance paga.</p>
                </div>
                {!showForm && !editing && (
                    <button onClick={() => setShowForm(true)}
                        className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg font-medium transition-all active:scale-95">
                        <Plus size={20} /> Nuevo objetivo
                    </button>
                )}
            </div>

            {yearGoals.length > 0 && (
                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Avance del {year}</span>
                        <span className="text-sm text-slate-500">
                            <b className="text-indigo-600 dark:text-indigo-400 text-lg">{pctText(yearProgress)}</b>
                            {' '}· {completed}/{yearGoals.length} cumplidos
                            {isCurrent && <> · pasó el {pctText(yearElapsed(year, new Date()))} del año</>}
                        </span>
                    </div>
                    <GoalProgress progress={yearProgress} big />
                </div>
            )}

            {showForm && <GoalForm year={year} onSubmit={create} onCancel={() => setShowForm(false)} />}
            {editing && <GoalForm initial={editing} year={year} onSubmit={update} onCancel={() => setEditing(null)} />}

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
                        Definí qué querés lograr este año y cómo lo vas a medir. Al cruzar 25, 50, 75 y 100% cobrás XP y oro.
                    </p>
                    <div className="mt-4 flex justify-center">
                        <DeltaChips xp={GOAL_MILESTONES.reduce((a, m) => a + m.xp, 0)} gold={GOAL_MILESTONES.reduce((a, m) => a + m.gold, 0)} suffix="en total por objetivo cumplido" />
                    </div>
                </div>
            ) : (
                <div className="grid lg:grid-cols-2 gap-4 items-start">
                    {yearGoals.map(g => (
                        <GoalCard key={g.id} goal={g} onChange={replace} onRemove={remove}
                            onEdit={(x) => { setShowForm(false); setEditing(x); }} />
                    ))}
                </div>
            )}
        </div>
    );
};

export default GoalsView;

import React, { useState } from 'react';
import { useHabits } from '../context/HabitContext';
import { Frequency, MetricType } from '../types';
import { X, Check, Swords, Skull, SlidersHorizontal } from 'lucide-react';
import { cn } from '../utils/cn';
import type { Attribute, HabitKind } from '../types/game';
import {
    ATTRIBUTES, ATTRIBUTE_KEYS, BAD_PRESETS, GOOD_PRESETS, WEEKDAYS, WORKDAYS, WORKING_DAYS, skipsDaysOff, attributeForTags, habitTags, toAttribute, parseActiveDays, resolveHabitValues,
    DURATION_UNIT, WEIGHT_UNIT, amountText, isDuration, isWeight, parseAmount,
} from '../game/rules';
import { TagInput } from './TagChips';

import { Habit } from '../types';

interface AddHabitModalProps {
    onClose: () => void;
    initialHabit?: Habit;
    initialKind?: HabitKind;
}

const AddHabitModal: React.FC<AddHabitModalProps> = ({ onClose, initialHabit, initialKind }) => {
    const { addHabit, updateHabit, allTags } = useHabits();

    const [name, setName] = useState(initialHabit?.name || '');
    const [frequency, setFrequency] = useState<Frequency>(initialHabit?.frequency || 'daily');
    const [metricType, setMetricType] = useState<MetricType>(initialHabit?.metricType || 'boolean');

    // Conditionally shown fields
    const [goal, setGoal] = useState<number>(initialHabit?.goal || 1);
    const [targetValue, setTargetValue] = useState<number>(initialHabit?.targetValue || 1);
    const [unit, setUnit] = useState(initialHabit?.unit || '');
    const duration = metricType === 'numeric' && isDuration(unit);
    const weight = metricType === 'numeric' && isWeight(unit);
    const [targetText, setTargetText] = useState(amountText(initialHabit?.targetValue || 1, initialHabit?.unit)); // what is typed for a duration target
    const targetInvalid = duration && !parseAmount(targetText, unit);
    const shown = (value: number) => (duration ? `${amountText(value, unit)} h` : `${value} ${unit}`.trim());
    const [minValue, setMinValue] = useState(initialHabit?.minValue ? amountText(initialHabit.minValue, initialHabit.unit) : '');
    const [tags, setTags] = useState<string[]>(initialHabit ? habitTags(initialHabit) : []);

    // Game settings
    const [kind, setKind] = useState<HabitKind>(initialHabit?.kind || initialKind || 'good');
    const [difficulty, setDifficulty] = useState<string>(
        initialHabit?.difficulty || ((initialHabit?.kind || initialKind) === 'bad' ? 'medium' : 'easy')
    );
    const [attribute, setAttribute] = useState<Attribute | null>(toAttribute(initialHabit?.attribute));
    const [customize, setCustomize] = useState(
        initialHabit?.customXp != null || initialHabit?.customGold != null || initialHabit?.customHp != null
    );
    const [customXp, setCustomXp] = useState(initialHabit?.customXp?.toString() ?? '');
    const [customGold, setCustomGold] = useState(initialHabit?.customGold?.toString() ?? '');
    const [customHp, setCustomHp] = useState(initialHabit?.customHp?.toString() ?? '');

    const [activeDays, setActiveDays] = useState<number[] | null>(parseActiveDays(initialHabit?.activeDays));

    const [workingOnly, setWorkingOnly] = useState(skipsDaysOff(initialHabit?.activeDays));

    const toggleDay = (day: number) => {
        const current = activeDays ?? WEEKDAYS.map(w => w.day);
        const next = current.includes(day) ? current.filter(d => d !== day) : [...current, day];
        if (next.length === 0) return;
        setActiveDays(next.length === 7 ? null : next);
        setWorkingOnly(false);
    };
    const activeDaysStr = workingOnly ? WORKING_DAYS : activeDays ? [...activeDays].sort().join(',') : null;

    const changeMetric = (next: string) => {
        const toDuration = next === 'duration';
        const toWeight = next === 'weight';
        if (toDuration !== duration || toWeight !== weight) {
            const value = toDuration ? 60 : 1;
            setUnit(toDuration ? DURATION_UNIT : toWeight ? WEIGHT_UNIT : '');
            setTargetValue(value);
            setTargetText(amountText(value, DURATION_UNIT));
            setMinValue('');
        }
        setMetricType(next === 'boolean' ? 'boolean' : 'numeric');
    };

    const isBad = kind === 'bad';
    const presets: Record<string, { label: string; xp?: number; gold: number; hp: number; hint: string }> =
        isBad ? BAD_PRESETS : GOOD_PRESETS;

    const changeKind = (next: HabitKind) => {
        setKind(next);
        // Keep difficulty valid for the selected kind
        setDifficulty(next === 'bad' ? 'medium' : 'easy');
    };

    const parseCustom = (v: string) => {
        if (!customize || v.trim() === '') return null;
        const n = parseInt(v);
        return isNaN(n) || n < 0 ? null : n;
    };

    const preview = resolveHabitValues({
        id: '', name, tags, kind, difficulty, attribute, frequency, metricType, targetValue, goal,
        customXp: isBad ? null : parseCustom(customXp), customGold: parseCustom(customGold), customHp: parseCustom(customHp),
    });
    const presetValues = presets[difficulty];
    const parsedMin = (() => {
        const n = parseAmount(minValue, unit);
        return n === null || n <= 0 || n >= targetValue ? null : n;
    })();
    const autoAttribute = ATTRIBUTES[attributeForTags(tags)];

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || targetInvalid) return;

        const habitData = {
            name,
            // Bad habits count relapses per day
            frequency: isBad ? 'daily' as Frequency : frequency,
            metricType: isBad ? 'numeric' as MetricType : metricType,
            goal: isBad || frequency === 'daily' ? 1 : goal,
            targetValue: isBad ? (duration ? targetValue : 1) : metricType === 'boolean' ? 1 : targetValue,
            unit: isBad ? (duration ? DURATION_UNIT : 'recaídas') : metricType === 'boolean' ? undefined : unit,
            kind,
            difficulty,
            attribute,
            customXp: isBad ? null : parseCustom(customXp),
            customGold: parseCustom(customGold),
            customHp: parseCustom(customHp),
            activeDays: !isBad && frequency === 'daily' ? activeDaysStr : null,
            minValue: !isBad && metricType === 'numeric' && parsedMin !== null ? parsedMin : null,
            tags,
            // Keep original start date if editing, else new
            startDate: initialHabit?.startDate || new Date().toISOString()
        };

        if (initialHabit) {
            updateHabit(initialHabit.id, habitData);
        } else {
            addHabit(habitData);
        }

        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick={onClose} />

            {/* Modal */}
            <div className="relative bg-white rounded-2xl w-full max-w-lg shadow-2xl p-6 md:p-8 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-2xl font-bold text-slate-900">
                        {initialHabit ? (isBad ? 'Editar mal hábito' : 'Editar hábito') : (isBad ? 'Nuevo mal hábito' : 'Nuevo hábito')}
                    </h2>
                    <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100">
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    {/* Kind */}
                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                        <button
                            type="button"
                            onClick={() => changeKind('good')}
                            className={cn("flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all",
                                !isBad ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700")}
                        >
                            <Swords size={16} /> Hábito bueno
                        </button>
                        <button
                            type="button"
                            onClick={() => changeKind('bad')}
                            className={cn("flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all",
                                isBad ? "bg-white text-rose-600 shadow-sm" : "text-slate-500 hover:text-slate-700")}
                        >
                            <Skull size={16} /> Mal hábito
                        </button>
                    </div>

                    {/* Name */}
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">
                            {isBad ? '¿Qué querés dejar de hacer?' : '¿Qué querés hacer?'}
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            placeholder={isBad ? 'ej. Comer chatarra, scrollear en la cama...' : 'ej. Leer 15 minutos, caminar, meditar…'}
                            className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 outline-none transition-all text-lg"
                        />
                    </div>

                    {/* Tags */}
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">Etiquetas</label>
                        <TagInput value={tags} onChange={setTags} suggestions={allTags} />
                    </div>

                    {isBad && (
                        <div>
                            <label htmlFor="bad-measure" className="block text-sm font-bold text-slate-700 mb-2">¿Cómo lo medís?</label>
                            <select
                                id="bad-measure"
                                value={duration ? 'duration' : 'numeric'}
                                onChange={e => changeMetric(e.target.value)}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 outline-none transition-all appearance-none"
                            >
                                <option value="numeric">Veces que caigo</option>
                                <option value="duration">Tiempo, con un límite por día</option>
                            </select>
                            {duration && (
                                <label className="block mt-3 text-sm text-slate-600">
                                    Límite por día
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={targetText}
                                        onChange={e => {
                                            setTargetText(e.target.value);
                                            const n = parseAmount(e.target.value, unit);
                                            if (n) setTargetValue(n);
                                        }}
                                        aria-invalid={targetInvalid}
                                        placeholder="3:00"
                                        className="ml-3 w-24 px-3 py-2 rounded-lg border border-slate-200"
                                    />
                                    <span className="ml-2 text-slate-500">horas:minutos</span>
                                    {targetInvalid && <span className="block mt-1 text-xs text-red-500">Escribilo como 3:00 (hasta 24:00).</span>}
                                </label>
                            )}
                        </div>
                    )}

                    {!isBad && (<>
                    <div className="grid grid-cols-2 gap-6">
                        {/* Frequency */}
                        <div>
                            <label className="block text-sm font-bold text-slate-700 mb-2">¿Cada cuánto?</label>
                            <select
                                value={frequency}
                                onChange={(e) => setFrequency(e.target.value as Frequency)}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 outline-none transition-all appearance-none"
                            >
                                <option value="daily">Diario</option>
                                <option value="weekly">Semanal</option>
                                <option value="monthly">Mensual</option>
                            </select>
                        </div>

                        {/* Metric Type */}
                        <div>
                            <label className="block text-sm font-bold text-slate-700 mb-2">¿Cómo lo medís?</label>
                            <select
                                value={duration ? 'duration' : weight ? 'weight' : metricType}
                                onChange={(e) => changeMetric(e.target.value)}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 outline-none transition-all appearance-none"
                            >
                                <option value="boolean">Sí / No</option>
                                <option value="numeric">Cantidad</option>
                                <option value="duration">Horas y minutos (7:30)</option>
                                <option value="weight">Peso corporal (72,5 kg)</option>
                            </select>
                        </div>
                    </div>

                    {/* Active days (daily habits) */}
                    {frequency === 'daily' && (
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="text-sm font-bold text-slate-700">¿Qué días?</label>
                                <div className="flex gap-1 text-xs font-bold">
                                    <button type="button" onClick={() => { setActiveDays(null); setWorkingOnly(false); }}
                                        className={cn("px-2 py-1 rounded-md", activeDaysStr === null ? "bg-indigo-50 text-indigo-700" : "text-slate-400 hover:text-slate-600")}>
                                        Todos
                                    </button>
                                    <button type="button" onClick={() => { setActiveDays(WORKDAYS.split(',').map(Number)); setWorkingOnly(false); }}
                                        className={cn("px-2 py-1 rounded-md", activeDaysStr === WORKDAYS ? "bg-indigo-50 text-indigo-700" : "text-slate-400 hover:text-slate-600")}>
                                        Lun–Vie
                                    </button>
                                    <button type="button" onClick={() => { setActiveDays(WORKDAYS.split(',').map(Number)); setWorkingOnly(true); }}
                                        className={cn("px-2 py-1 rounded-md", workingOnly ? "bg-indigo-50 text-indigo-700" : "text-slate-400 hover:text-slate-600")}>
                                        Laborables
                                    </button>
                                </div>
                            </div>
                            <div className="flex gap-1.5">
                                {WEEKDAYS.map(w => {
                                    const on = !activeDays || activeDays.includes(w.day);
                                    return (
                                        <button key={w.day} type="button" onClick={() => toggleDay(w.day)} title={w.label}
                                            className={cn("flex-1 py-2 rounded-lg text-sm font-bold transition-all",
                                                on ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-400 hover:bg-slate-200")}>
                                            {w.short}
                                        </button>
                                    );
                                })}
                            </div>
                            {activeDays && <p className="mt-1.5 text-xs text-slate-400">{workingOnly ? 'Lunes a viernes, salvo feriados y los días no laborables que cargues en Configuración. ' : ''}Los días libres no cuentan como incumplidos ni cortan la racha.</p>}
                        </div>
                    )}

                    {/* Conditional Fields */}
                    {weight && <p className="text-xs text-slate-500">Anotás cuánto pesás y, con cualquier valor, cuenta como cumplido.</p>}
                    {(frequency !== 'daily' || (metricType === 'numeric' && !weight)) && (
                        <div className="p-4 bg-slate-50 rounded-xl space-y-4 border border-slate-100">
                            {frequency !== 'daily' && (
                                <div>
                                    <label className="block text-sm font-medium text-slate-600 mb-1">
                                        Veces por {frequency === 'weekly' ? 'semana' : 'mes'}
                                    </label>
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="number"
                                            min="1"
                                            value={goal}
                                            onChange={e => setGoal(parseInt(e.target.value) || 1)}
                                            className="w-20 px-3 py-2 rounded-lg border border-slate-200"
                                        />
                                        <span className="text-slate-500 text-sm">veces</span>
                                    </div>
                                </div>
                            )}

                            {metricType === 'numeric' && !weight && (
                                <div>
                                    <label className="block text-sm font-medium text-slate-600 mb-2">Objetivo por día</label>
                                    {duration ? (
                                        <>
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                value={targetText}
                                                onChange={e => {
                                                    setTargetText(e.target.value);
                                                    const n = parseAmount(e.target.value, unit);
                                                    if (n) setTargetValue(n);
                                                }}
                                                aria-label="Objetivo en horas y minutos"
                                                aria-invalid={targetInvalid}
                                                className="w-32 px-3 py-2 rounded-lg border border-slate-200"
                                                placeholder="7:30"
                                            />
                                            <span className="ml-2 text-sm text-slate-500">horas:minutos</span>
                                            {targetInvalid && <p className="mt-1 text-xs text-red-500">Escribilo como 7:30 (hasta 24:00).</p>}
                                        </>
                                    ) : <div className="flex gap-3">
                                        <div className="flex-1">
                                            <input
                                                type="number"
                                                min="1"
                                                value={targetValue}
                                                onChange={e => setTargetValue(parseInt(e.target.value) || 1)}
                                                className="w-full px-3 py-2 rounded-lg border border-slate-200"
                                                placeholder="Cantidad"
                                            />
                                        </div>
                                        <div className="flex-1">
                                            <input
                                                type="text"
                                                value={unit}
                                                onChange={e => setUnit(e.target.value)}
                                                className="w-full px-3 py-2 rounded-lg border border-slate-200"
                                                placeholder="Unidad (ej. páginas, min)"
                                            />
                                        </div>
                                    </div>}
                                    <label className="block text-sm font-medium text-slate-600 mt-4 mb-2">
                                        Mínimo viable <span className="text-slate-400 font-normal">(opcional)</span>
                                    </label>
                                    <input
                                        type={duration ? 'text' : 'number'}
                                        inputMode="numeric"
                                        min="1"
                                        value={minValue}
                                        onChange={e => setMinValue(e.target.value)}
                                        className="w-32 px-3 py-2 rounded-lg border border-slate-200"
                                        placeholder={`ej. ${amountText(Math.max(1, Math.round(targetValue / 3)), unit)}`}
                                    />
                                    {minValue !== '' && parsedMin === null && (
                                        <p className="mt-1 text-xs text-red-500">Tiene que ser menor que el objetivo ({shown(targetValue)}).</p>
                                    )}
                                    <ul className="mt-2 text-xs text-slate-500 space-y-0.5">
                                        {parsedMin !== null && (
                                            <li>🟡 Desde {shown(parsedMin)}: no perdés vida ni racha (sin recompensa)</li>
                                        )}
                                        <li>✅ Desde {shown(targetValue)}: recompensa completa</li>
                                        <li>🔥 Más de {shown(targetValue)}: +50% por cada {duration ? shown(targetValue) : targetValue} extra (hasta ×3)</li>
                                    </ul>
                                </div>
                            )}
                        </div>
                    )}
                    </>)}

                    {/* Difficulty / severity */}
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">
                            {isBad ? 'Severidad' : 'Dificultad'}
                        </label>
                        <div className={cn("grid gap-2", isBad ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
                            {Object.entries(presets).map(([key, p]) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setDifficulty(key)}
                                    title={p.hint}
                                    className={cn(
                                        "rounded-xl border px-2 py-2 text-left transition-all",
                                        difficulty === key
                                            ? (isBad ? "border-rose-400 bg-rose-50 ring-2 ring-rose-100" : "border-indigo-400 bg-indigo-50 ring-2 ring-indigo-100")
                                            : "border-slate-200 hover:border-slate-300"
                                    )}
                                >
                                    <span className="block text-sm font-bold text-slate-800">{p.label}</span>
                                    <span className="block text-[11px] text-slate-500">
                                        {isBad ? `−${p.gold} 🪙 −${p.hp} ❤️` : `+${p.xp} XP +${p.gold} 🪙`}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">{presetValues?.hint}</p>
                    </div>

                    {/* Attribute (good habits only; bad-habit clean days always train Templanza) */}
                    {!isBad && (
                        <div>
                            <label className="block text-sm font-bold text-slate-700 mb-2">Virtudes</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => setAttribute(null)}
                                    className={cn("px-3 py-1.5 rounded-full border text-xs font-bold transition-all",
                                        attribute === null ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500")}
                                >
                                    Auto ({autoAttribute.icon} {autoAttribute.label})
                                </button>
                                {ATTRIBUTE_KEYS.map(key => (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => setAttribute(key)}
                                        title={ATTRIBUTES[key].hint}
                                        className={cn("px-3 py-1.5 rounded-full border text-xs font-bold transition-all",
                                            attribute === key ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500 hover:border-slate-300")}
                                    >
                                        {ATTRIBUTES[key].icon} {ATTRIBUTES[key].label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Custom values */}
                    <div className="rounded-xl border border-slate-200 p-4">
                        <button
                            type="button"
                            onClick={() => setCustomize(c => !c)}
                            className="w-full flex items-center justify-between text-sm font-bold text-slate-700"
                        >
                            <span className="flex items-center gap-2"><SlidersHorizontal size={16} /> Personalizar valores</span>
                            <span className={cn("w-9 h-5 rounded-full p-0.5 transition-colors", customize ? "bg-indigo-600" : "bg-slate-300")}>
                                <span className={cn("block w-4 h-4 rounded-full bg-white transition-transform", customize && "translate-x-4")} />
                            </span>
                        </button>
                        {customize && (
                            <div className={cn("grid gap-3 mt-4", isBad ? "grid-cols-2" : "grid-cols-3")}>
                                {!isBad && (
                                    <label className="text-xs font-medium text-slate-500">
                                        XP que gana
                                        <input type="number" min="0" value={customXp} onChange={e => setCustomXp(e.target.value)}
                                            placeholder={String(presetValues?.xp ?? '')}
                                            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-800" />
                                    </label>
                                )}
                                <label className="text-xs font-medium text-slate-500">
                                    {isBad ? 'Oro que resta' : 'Oro que gana'}
                                    <input type="number" min="0" value={customGold} onChange={e => setCustomGold(e.target.value)}
                                        placeholder={String(presetValues?.gold ?? '')}
                                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-800" />
                                </label>
                                <label className="text-xs font-medium text-slate-500">
                                    {isBad ? 'Vida que resta' : 'Daño si no la hacés'}
                                    <input type="number" min="0" value={customHp} onChange={e => setCustomHp(e.target.value)}
                                        placeholder={String(presetValues?.hp ?? '')}
                                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-800" />
                                </label>
                            </div>
                        )}
                        <p className="mt-3 text-xs text-slate-500">
                            {isBad
                                ? <>{duration ? 'Si te pasás del límite' : 'Cada recaída'}: <b className="text-rose-600">−{preview.gold} 🪙 −{preview.hp} ❤️</b>. {duration ? 'Cada día registrado dentro del límite' : 'Cada día sin caer'}: +5 XP de Templanza.</>
                                : <>Al completarlo: <b className="text-indigo-600">+{preview.xp} XP +{preview.gold} 🪙</b>
                                    {frequency === 'daily' && <> · Si no lo hacés: <b className="text-rose-600">−{preview.hp} ❤️</b></>}
                                    <span className="text-slate-400"> (antes del combo y del modo de dificultad)</span></>}
                        </p>
                    </div>

                    <button
                        type="submit"
                        disabled={!name.trim()}
                        className={cn(
                            "w-full py-4 rounded-xl flex items-center justify-center gap-2 font-bold text-lg transition-all",
                            name.trim()
                                ? (isBad
                                    ? "bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-500/30 hover:scale-[1.02]"
                                    : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/30 hover:scale-[1.02]")
                                : "bg-slate-200 text-slate-400 cursor-not-allowed"
                        )}
                    >
                        <Check size={20} />
                        {initialHabit ? 'Guardar cambios' : isBad ? 'Crear mal hábito' : 'Crear hábito'}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default AddHabitModal;

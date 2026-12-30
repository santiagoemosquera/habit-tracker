import React, { useState } from 'react';
import { X } from 'lucide-react';
import { addDays, format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useHabits } from '../context/HabitContext';
import { holidayName, isDayOff } from '../game/holidays';
import { parseLocalDate } from '../utils/dateHelpers';

const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const MAX_RANGE = 60;

/** Upcoming non-working days: national holidays plus the ones the user adds (vacations, bridges). */
const DaysOffModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { daysOff, setDaysOff } = useHabits();
    const today = iso(new Date());
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const upcoming = Array.from({ length: 366 }, (_, i) => iso(addDays(parseLocalDate(today), i)))
        .filter(d => isDayOff(d, daysOff));

    const save = async (dates: string[], off: boolean) => {
        setSaving(true);
        setError('');
        const ok = await setDaysOff(dates, off);
        setSaving(false);
        if (!ok) setError('No se pudo guardar. Probá de nuevo.');
        return ok;
    };

    const add = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!from) return;
        const dates: string[] = [];
        for (let d = parseLocalDate(from); iso(d) <= (to || from); d = addDays(d, 1)) dates.push(iso(d));
        if (dates.length === 0) return setError('"Hasta" tiene que ser posterior a "Desde".');
        if (dates.length > MAX_RANGE) return setError(`Hasta ${MAX_RANGE} días por vez.`);
        if (await save(dates, true)) { setFrom(''); setTo(''); }
    };

    const field = "mt-1 block w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white";

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onKeyDown={e => e.key === 'Escape' && onClose()}>
            <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
            <div role="dialog" aria-modal="true" aria-label="Días no laborables"
                className="relative w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 p-5 shadow-xl">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Días no laborables</h3>
                        <p className="text-sm text-slate-500">Los hábitos de días laborables no se piden estos días.</p>
                    </div>
                    <button onClick={onClose} aria-label="Cerrar" className="p-2 -mr-2 -mt-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"><X size={18} /></button>
                </div>

                <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-3">
                    <label className="flex-1 min-w-32 text-xs font-bold text-slate-600 dark:text-slate-400">Desde
                        <input type="date" required value={from} onChange={e => setFrom(e.target.value)} className={field} />
                    </label>
                    <label className="flex-1 min-w-32 text-xs font-bold text-slate-600 dark:text-slate-400">Hasta (opcional)
                        <input type="date" min={from} value={to} onChange={e => setTo(e.target.value)} className={field} />
                    </label>
                    <button disabled={saving} className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50">Agregar</button>
                </form>
                {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
                <p className="mt-2 text-xs text-slate-500">Cargalos antes de que termine el día: la vida perdida en un día ya cerrado no vuelve.</p>

                <ul className="mt-4 divide-y divide-slate-100 dark:divide-zinc-800">
                    {upcoming.map(d => (
                        <li key={d} className="flex items-center justify-between gap-3 py-2 text-sm">
                            <span className="text-slate-800 dark:text-slate-100">
                                <span className="font-semibold first-letter:uppercase inline-block">{format(parseLocalDate(d), "EEE d 'de' MMM yyyy", { locale: es })}</span>
                                <span className="text-slate-500"> · {holidayName(d) ?? 'Agregado por vos'}</span>
                            </span>
                            <button disabled={saving} onClick={() => save([d], false)} className="text-xs font-bold text-slate-500 hover:text-red-600 disabled:opacity-50">
                                {holidayName(d) ? 'Trabajo igual' : 'Quitar'}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
};

export default DaysOffModal;

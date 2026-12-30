import React from 'react';
import { Flame, Shield, Star } from 'lucide-react';
import { useHabits } from '../context/HabitContext';
import { useGame, todayStr } from '../context/GameContext';
import { COMBO_THRESHOLD, MODES, PERFECT_DAY, isActiveOn, isBadHabit, isLogCompleted, isLogSatisfied, slipsOf } from '../game/rules';
import { cn } from '../utils/cn';
import { localDay } from '../utils/dateHelpers';

/** Today at a glance: dailies done, what's missing for the Perfect Day, combo. */
const DaySummary: React.FC = () => {
    const { habits, logs } = useHabits();
    const { player } = useGame();
    const today = todayStr();

    const dailies = habits.filter(h =>
        !h.archived && !isBadHabit(h) && h.frequency === 'daily' && isActiveOn(h, today)
        && (!h.createdAt || localDay(h.createdAt) <= today));
    if (dailies.length === 0) return null;

    const valueOf = (id: string) => logs.find(l => l.habitId === id && l.date === today)?.value ?? 0;
    const done = dailies.filter(h => isLogCompleted(h, valueOf(h.id)));
    const safe = dailies.filter(h => isLogSatisfied(h, valueOf(h.id)));
    const missing = dailies.filter(h => !isLogCompleted(h, valueOf(h.id)));
    const perfect = missing.length === 0;
    const keepsCombo = safe.length / dailies.length >= COMBO_THRESHOLD;
    const reward = MODES[player?.mode ?? 'normal'].reward;
    const relapses = habits.filter(h => isBadHabit(h) && slipsOf(h, valueOf(h.id)) > 0).length;

    return (
        <div className={cn(
            "rounded-2xl border p-4 shadow-sm",
            perfect ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30"
                : "bg-white border-slate-200 dark:bg-zinc-900 dark:border-zinc-800"
        )}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm text-slate-600 dark:text-slate-300">
                    <b className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{done.length}</b>
                    <span className="text-slate-400"> / {dailies.length}</span> diarios hechos
                </span>
                <span className="flex items-center gap-3 text-xs font-semibold">
                    {player && (
                        <span className={cn("flex items-center gap-1", player.combo > 0 ? "text-orange-500" : "text-slate-400")}
                            title="Días seguidos cumpliendo al menos el 80% de los diarios. Multiplica los premios.">
                            <Flame size={14} className={player.combo > 0 ? "fill-orange-500" : ""} />
                            Combo {player.combo}{player.combo > 0 && ` · ×${player.comboMultiplier.toFixed(2)}`}
                        </span>
                    )}
                    {player && player.shields > 0 && (
                        <span className="flex items-center gap-1 text-sky-500" title="Escudos: protegen el combo un día">
                            <Shield size={13} /> {player.shields}
                        </span>
                    )}
                </span>
            </div>

            {/* One segment per daily */}
            <div className="flex gap-1 mt-3">
                {dailies.map(h => {
                    const v = valueOf(h.id);
                    return (
                        <div key={h.id} title={h.name} className={cn("h-2 flex-1 rounded-full",
                            isLogCompleted(h, v) ? "bg-emerald-500" : isLogSatisfied(h, v) ? "bg-amber-400" : "bg-slate-200 dark:bg-zinc-800")} />
                    );
                })}
            </div>

            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                {perfect ? (
                    <span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                        <Star size={16} className="fill-current" /> ¡Día Perfecto! Bonus cobrado; al cerrar el día recuperás +{PERFECT_DAY.regen} ❤️.
                    </span>
                ) : (
                    <>
                        {missing.length === 1 ? 'Te falta ' : `Te faltan ${missing.length}: `}
                        <b className="text-slate-800 dark:text-slate-100">{missing.slice(0, 3).map(h => h.name).join(', ')}{missing.length > 3 ? '…' : ''}</b>
                        {' '}para el <span className="font-semibold text-amber-600">⭐ Día Perfecto</span>
                        <span className="text-slate-400"> (+{Math.round(PERFECT_DAY.xp * reward)} XP, +{Math.round(PERFECT_DAY.gold * reward)} 🪙)</span>
                        {!keepsCombo && player && player.combo > 0 && (
                            <span className="block text-xs text-orange-600 mt-1">Con menos del 80% hoy se corta el combo.</span>
                        )}
                    </>
                )}
                {relapses > 0 && <span className="block text-xs text-rose-500 mt-1">{relapses} {relapses === 1 ? 'recaída' : 'recaídas'} hoy.</span>}
            </p>
        </div>
    );
};

export default DaySummary;

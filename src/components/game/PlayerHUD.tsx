import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Coins, Flame, Heart, Shield } from 'lucide-react';
import { useGame } from '../../context/GameContext';
import { cn } from '../../utils/cn';
import ProgressBar from './ProgressBar';

/** Compact one-line status: level, XP, HP, gold and combo. Opens the character page. */
const PlayerHUD: React.FC = () => {
    const { player, gameError } = useGame();
    const navigate = useNavigate();

    if (!player) {
        return (
            <div className="mx-4 mt-4 h-12 rounded-2xl bg-slate-100 dark:bg-zinc-900/60 animate-pulse flex items-center justify-center text-xs text-slate-400">
                {gameError}
            </div>
        );
    }

    const hpPct = player.hp / player.maxHp;
    const inDebt = player.gold < 0;

    return (
        <button
            onClick={() => navigate('/personaje')}
            className="mx-4 mt-4 w-[calc(100%-2rem)] text-left rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-sm hover:shadow-md transition-shadow px-3 py-2 flex items-center gap-3"
            title="Ver personaje"
        >
            <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex flex-col items-center justify-center shadow-md shadow-indigo-500/30">
                <span className="text-[8px] font-bold uppercase leading-none opacity-80">Nv</span>
                <span className="text-base font-black leading-none">{player.level}</span>
            </div>

            {/* XP and HP side by side on desktop, stacked on phones */}
            <div className="flex-1 min-w-0 grid sm:grid-cols-2 gap-x-4 gap-y-1">
                <div className="flex items-center gap-2 min-w-0" title={`${player.title}: ${player.xpIntoLevel}/${player.xpForNext} XP para el nivel ${player.level + 1}`}>
                    <span className="text-[10px] font-black text-indigo-500 w-4">XP</span>
                    <ProgressBar value={player.xpIntoLevel} max={player.xpForNext} className="h-1.5" barClassName="bg-gradient-to-r from-indigo-500 to-violet-500" />
                    <span className="text-[10px] font-medium text-slate-400 tabular-nums whitespace-nowrap">{player.xpIntoLevel}/{player.xpForNext}</span>
                </div>
                <div className="flex items-center gap-2 min-w-0" title="Vida: los diarios sin hacer y las recaídas la bajan; en 0 perdés oro y el combo">
                    <Heart size={12} className="text-rose-500 fill-rose-500 flex-shrink-0 w-4" />
                    <ProgressBar
                        value={player.hp}
                        max={player.maxHp}
                        className="h-1.5"
                        barClassName={cn(hpPct > 0.5 ? "bg-rose-500" : hpPct > 0.25 ? "bg-orange-500" : "bg-red-600 animate-pulse")}
                    />
                    <span className="text-[10px] font-medium text-slate-400 tabular-nums whitespace-nowrap">{player.hp}/{player.maxHp}</span>
                </div>
            </div>

            <div className="flex-shrink-0 flex items-center gap-3 text-sm font-black tabular-nums">
                <span
                    className={cn("flex items-center gap-1", inDebt ? "text-red-500" : "text-amber-500")}
                    title={inDebt
                        ? 'Estás en deuda: no podés canjear premios hasta volver a positivo. Recuperás oro cumpliendo hábitos y misiones.'
                        : 'Oro para canjear en la Tienda'}
                >
                    <Coins size={14} /> {player.gold}
                </span>
                {player.shields > 0 && (
                    <span className="hidden sm:flex items-center gap-0.5 text-sky-500 text-xs" title="Escudos de racha">
                        <Shield size={12} className="fill-sky-500/30" />{player.shields}
                    </span>
                )}
                <span
                    className={cn("flex items-center gap-0.5 text-xs", player.combo > 0 ? "text-orange-500" : "text-slate-400")}
                    title={`Combo de ${player.combo} días: premios ×${player.comboMultiplier.toFixed(2)}`}
                >
                    <Flame size={13} className={player.combo > 0 ? "fill-orange-500" : ""} />
                    {player.combo}
                </span>
            </div>
        </button>
    );
};

export default PlayerHUD;

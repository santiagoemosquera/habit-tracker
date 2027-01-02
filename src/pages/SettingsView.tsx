import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useGame } from '../context/GameContext';
import InstallSection from '../components/InstallSection';
import DaysOffSection from '../components/DaysOffSection';

const SettingsView: React.FC = () => {
    const { resetGame, notify } = useGame();
    const [resetting, setResetting] = useState(false);

    const restart = async () => {
        const answer = prompt(
            'Esto borra tu nivel, XP, oro, vida, combo, escudos e historial de recompensas.\n' +
            'Se conservan tus hábitos, sus registros, las misiones y los premios de la tienda.\n\n' +
            'Escribí REINICIAR para confirmar:'
        );
        if (answer?.trim().toUpperCase() !== 'REINICIAR') return;
        setResetting(true);
        try {
            await resetGame();
        } catch {
            notify('No se pudo reiniciar la partida');
        } finally {
            setResetting(false);
        }
    };

    return (
        <div className="p-4 space-y-6">
            <h2 className="text-3xl font-black text-slate-900 dark:text-white">Configuración</h2>

            <InstallSection />

            <DaysOffSection />

            {/* Danger zone */}
            <section className="rounded-3xl border border-red-200 dark:border-red-900/60 p-5">
                <h3 className="font-bold text-lg text-red-600 dark:text-red-400">Empezar de cero</h3>
                <p className="text-sm text-slate-500 mt-1">
                    Volvés a nivel 1 con 0 de oro y la vida llena. Se borra el historial del juego, pero tus hábitos,
                    sus registros, las misiones y los premios de la tienda se mantienen. No se puede deshacer.
                </p>
                <button
                    onClick={restart}
                    disabled={resetting}
                    className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 font-bold text-sm hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                >
                    <RotateCcw size={16} /> {resetting ? 'Reiniciando…' : 'Reiniciar partida'}
                </button>
            </section>
        </div>
    );
};

export default SettingsView;

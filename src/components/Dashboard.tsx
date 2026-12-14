import React, { useState } from 'react';
import { useHabits } from '../context/HabitContext';
import { Plus, Flame, Skull } from 'lucide-react';
import HabitList from './HabitList';
import AddHabitModal from './AddHabitModal';
import DaySummary from './DaySummary';

const Dashboard: React.FC = () => {
    const { habits, isLoading } = useHabits();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isBadModalOpen, setIsBadModalOpen] = useState(false);
    const dateLabel = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

    return (
        <div className="p-4 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold text-slate-900 dark:text-white">Hoy</h2>
                    <p className="text-slate-500 mt-1 first-letter:uppercase">{dateLabel}</p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setIsModalOpen(true)}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg font-medium transition-all active:scale-95"
                    >
                        <Plus size={20} />
                        Nuevo hábito
                    </button>
                    <button
                        onClick={() => setIsBadModalOpen(true)}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 px-4 py-2.5 rounded-lg font-medium transition-all active:scale-95"
                    >
                        <Skull size={18} />
                        Mal hábito
                    </button>
                </div>
            </div>

            {isLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[0, 1, 2].map(i => <div key={i} className="h-36 rounded-2xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />)}
                </div>
            ) : habits.length === 0 ? (
                <div className="text-center py-20 bg-white dark:bg-zinc-900 rounded-3xl border border-dashed border-slate-300 dark:border-zinc-700">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 mb-4">
                        <Flame size={32} />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Todavía no tenés hábitos</h3>
                    <p className="text-slate-500 max-w-sm mx-auto mt-2">Empezá con uno chico. Cada hábito cumplido te da XP y oro.</p>
                    <button
                        onClick={() => setIsModalOpen(true)}
                        className="mt-6 text-indigo-600 font-medium hover:text-indigo-700 hover:underline"
                    >
                        Crear el primero
                    </button>
                </div>
            ) : (
                <>
                    <DaySummary />
                    <HabitList />
                </>
            )}

            {isModalOpen && <AddHabitModal onClose={() => setIsModalOpen(false)} />}
            {isBadModalOpen && <AddHabitModal onClose={() => setIsBadModalOpen(false)} initialKind="bad" />}
        </div>
    );
};

export default Dashboard;

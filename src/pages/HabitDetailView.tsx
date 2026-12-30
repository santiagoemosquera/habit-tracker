import React, { useState } from 'react';
import { format } from 'date-fns';
import { useParams, useNavigate } from 'react-router-dom';
import { useHabits } from '../context/HabitContext';
import { ArrowLeft, Flame, Calendar as CalendarIcon, Trophy, Target } from 'lucide-react';
import { cn } from '../utils/cn';
import MonthCalendar from '../components/CalendarView';
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { getWeeklyStats, getMonthlyStats, getYearlyStats } from '../utils/chartUtils';
import { calculateMonthlyCompliance } from '../utils/statsUtils';
import { amountText, describeHabit, unitLabel, isDuration, isLimit, isWeight, parseAmount } from '../game/rules';

type Tab = 'week' | 'month' | 'year';

const HabitDetailView = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { habits, logs, getHabitStats, toggleHabitCompletion } = useHabits();
    const [activeTab, setActiveTab] = useState<Tab>('month');

    const habit = habits.find(h => h.id === id);

    if (!habit) {
        return (
            <div className="p-8 text-center">
                <p className="text-slate-500">No se encontró el hábito</p>
                <button onClick={() => navigate(-1)} className="mt-4 text-indigo-500">Volver</button>
            </div>
        );
    }

    const stats = getHabitStats(habit.id);
    const habitLogs = logs.filter(l => l.habitId === habit.id);
    const compliance = calculateMonthlyCompliance(habit, habitLogs);

    // Dynamic Chart Data
    const weight = isWeight(habit.unit);
    const totalsOf = { week: getWeeklyStats, month: getMonthlyStats, year: getYearlyStats }[activeTab];
    let chartData = totalsOf(habitLogs);
    if (weight) {
        // Weights are averaged, not added up
        const counts = totalsOf(habitLogs.map(l => ({ ...l, value: 1 })));
        chartData = chartData.map((p, i) => ({ ...p, value: Math.round(p.value / (counts[i].value || 1)) }));
    }

    return (
        <div className="text-slate-900 dark:text-slate-100">
            {/* Header */}
            <div className="px-4 pt-4 flex items-center gap-3">
                <button onClick={() => navigate(-1)} className="p-2 -ml-2 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-full transition-colors">
                    <ArrowLeft size={24} />
                </button>
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold leading-tight">{habit.name}</h1>
                    <p className="text-sm text-slate-500">{describeHabit(habit)}</p>
                </div>
            </div>

            <div className="p-4 space-y-6">

                {/* Stats Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-slate-100 dark:border-zinc-800 flex flex-col items-center justify-center gap-2">
                        <div className="p-2 bg-orange-100 dark:bg-orange-900/20 text-orange-500 rounded-full">
                            <Flame size={20} className="fill-current" />
                        </div>
                        <div className="text-center">
                            <span className="block text-2xl font-bold">{stats.currentStreak}</span>
                            <span className="text-xs text-slate-400">Racha actual</span>
                        </div>
                    </div>
                    <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-slate-100 dark:border-zinc-800 flex flex-col items-center justify-center gap-2">
                        <div className="p-2 bg-yellow-100 dark:bg-yellow-900/20 text-yellow-500 rounded-full">
                            <Trophy size={20} className="fill-current" />
                        </div>
                        <div className="text-center">
                            <span className="block text-2xl font-bold">{stats.longestStreak}</span>
                            <span className="text-xs text-slate-400">Mejor racha</span>
                        </div>
                    </div>
                    <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-slate-100 dark:border-zinc-800 flex flex-col items-center justify-center gap-2">
                        <div className="p-2 bg-blue-100 dark:bg-blue-900/20 text-blue-500 rounded-full">
                            <Target size={20} />
                        </div>
                        <div className="text-center">
                            <span className="block text-2xl font-bold">{stats.totalCompletions}</span>
                            <span className="text-xs text-slate-400">Días registrados</span>
                        </div>
                    </div>
                    <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-slate-100 dark:border-zinc-800 flex flex-col items-center justify-center gap-2">
                        <div className="p-2 bg-purple-100 dark:bg-purple-900/20 text-purple-500 rounded-full">
                            <CalendarIcon size={20} />
                        </div>
                        <div className="text-center">
                            <span className="block text-2xl font-bold">{compliance}%</span>
                            <span className="text-xs text-slate-400">Cumplimiento del mes</span>
                        </div>
                    </div>
                </div>

                {/* Charts Section */}
                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-100 dark:border-zinc-800 p-6">
                    <div className="flex items-center justify-between mb-6">
                        <h3 className="font-bold">Rendimiento</h3>
                        <div className="flex bg-slate-100 dark:bg-zinc-800 rounded-lg p-1">
                            {(['week', 'month', 'year'] as Tab[]).map((tab) => (
                                <button
                                    key={tab}
                                    onClick={() => setActiveTab(tab)}
                                    className={cn(
                                        "px-3 py-1 text-xs font-medium rounded-md transition-all capitalize",
                                        activeTab === tab
                                            ? "bg-white dark:bg-zinc-700 shadow-sm text-slate-900 dark:text-white"
                                            : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                                    )}
                                >
                                    {tab === 'week' ? 'Semana' : tab === 'month' ? 'Mes' : 'Año'}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="h-48 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData}>
                                <XAxis
                                    dataKey="name"
                                    axisLine={false}
                                    tickLine={false}
                                    tick={{ fontSize: 12, fill: '#94a3b8' }}
                                    dy={10}
                                />
                                <Tooltip
                                    cursor={{ fill: 'transparent' }}
                                    formatter={(v) => [weight ? `${amountText(Number(v), habit.unit)} kg` : isDuration(habit.unit) ? `${amountText(Number(v), habit.unit)} h` : `${v} ${unitLabel(habit.unit)}`.trim(), weight ? 'Promedio' : 'Total']}
                                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                                />
                                <Bar
                                    dataKey="value"
                                    fill="#f43f5e"
                                    radius={[4, 4, 4, 4]}
                                    barSize={32}
                                // Using the rose color from screenshot or user pref blue? 
                                // User selected Blue. Let's switch to blue-500 (#3b82f6)
                                />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Calendar Section */}
                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-100 dark:border-zinc-800 p-6">
                    <h3 className="font-bold mb-1">Historial</h3>
                    <p className="text-xs text-slate-400 mb-2">Tocá un día para marcarlo o desmarcarlo.</p>
                    <div className="max-w-md mx-auto">
                    <MonthCalendar
                        habit={habit}
                        logs={logs.filter(l => l.habitId === habit.id)}
                        onDayClick={(date) => {
                            const dateStr = format(date, 'yyyy-MM-dd');
                            const log = logs.find(l => l.habitId === habit.id && l.date === dateStr);

                            if (log) {
                                // Direct delete without confirm for smoother UX, or keep confirm if preferred. 
                                // User asked for "ability to delete". 
                                toggleHabitCompletion(habit.id, dateStr, 0);
                            } else if (weight || isLimit(habit)) {
                                const value = parseAmount(prompt(weight ? '¿Cuánto pesaste? (ej. 72,5)' : '¿Cuánto tiempo fue? (ej. 2:30)') ?? '', habit.unit);
                                if (value) toggleHabitCompletion(habit.id, dateStr, value);
                            } else {
                                toggleHabitCompletion(habit.id, dateStr, habit.metricType === 'boolean' ? 1 : habit.targetValue);
                            }
                        }}
                    />
                    </div>
                </div>

            </div>
        </div>
    );
};

export default HabitDetailView;

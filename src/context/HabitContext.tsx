import React, { createContext, useContext, ReactNode, useState, useEffect, useRef, useMemo } from 'react';
import { habitTags, normalizeTags } from '../game/rules';
import { Habit, HabitLog, HabitStats } from '../types';
import { calculateLongestStreak, calculateStreak } from '../utils/streakUtils';
import { api } from '../api/client';
import { todayStr, useGame } from './GameContext';

interface HabitContextType {
    habits: Habit[];
    logs: HabitLog[];
    isLoading: boolean;
    error: string | null;
    addHabit: (habit: Omit<Habit, 'id' | 'archived'>) => Promise<void>;
    updateHabit: (id: string, updates: Partial<Habit>) => Promise<void>;
    deleteHabit: (id: string) => Promise<void>;
    allTags: string[];
    renameTag: (oldTag: string, newTag: string) => Promise<void>;
    removeTag: (tag: string) => Promise<void>;
    reorderHabits: (orderedIds: string[]) => Promise<void>;
    toggleHabitCompletion: (habitId: string, date: string, value?: number) => Promise<void>;
    getHabitStats: (habitId: string) => HabitStats;
    daysOff: Record<string, boolean>;
    setDaysOff: (dates: string[], off: boolean) => Promise<boolean>;
}

const HabitContext = createContext<HabitContextType | undefined>(undefined);

export const HabitProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [rawHabits, setHabits] = useState<Habit[]>([]);
    const [daysOff, setDaysOffState] = useState<Record<string, boolean>>({});
    // Every habit carries the days-off exceptions, so isActiveOn() works anywhere
    const habits = useMemo(() => rawHabits.map(h => ({ ...h, daysOff })), [rawHabits, daysOff]);
    const [logs, setLogs] = useState<HabitLog[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const { applyGame } = useGame();
    const reorderQueue = useRef<Promise<unknown>>(Promise.resolve());

    // Initial Fetch
    useEffect(() => {
        const loadData = async () => {
            try {
                setIsLoading(true);
                const [habitsData, logsData, daysOffData] = await Promise.all([
                    api.habits.list(),
                    api.logs.list(),
                    api.game.daysOff().catch(() => ({})),
                ]);
                setHabits(habitsData);
                setLogs(logsData);
                setDaysOffState(daysOffData);
            } catch (err) {
                console.error(err);
                setError('Failed to load habits data');
            } finally {
                setIsLoading(false);
            }
        };
        loadData();
    }, []);

    const addHabit = async (habitData: Omit<Habit, 'id' | 'archived'>) => {
        try {
            const newHabit = await api.habits.create(habitData);
            setHabits(prev => [...prev, newHabit]);
        } catch (err) {
            console.error(err);
            setError('Failed to create habit');
        }
    };

    const updateHabit = async (id: string, updates: Partial<Habit>) => {
        try {
            const updated = await api.habits.update(id, updates);
            setHabits(prev => prev.map(h => h.id === id ? updated : h));
        } catch (err) {
            console.error(err);
            setError('Failed to update habit');
        }
    };

    const deleteHabit = async (id: string) => {
        try {
            await api.habits.delete(id);
            setHabits(prev => prev.filter(h => h.id !== id));
            setLogs(prev => prev.filter(l => l.habitId !== id));
        } catch (err) {
            console.error(err);
            setError('Failed to delete habit');
        }
    };

    const setDaysOff = async (dates: string[], off: boolean) => {
        try {
            const { daysOff: next, game } = await api.game.setDaysOff(dates, off, todayStr());
            setDaysOffState(next);
            applyGame(game);
            return true;
        } catch (err) {
            console.error(err);
            return false;
        }
    };

    // Every tag in use, most used first
    const allTags = useMemo(() => {
        const counts = new Map<string, number>();
        for (const h of habits) {
            if (h.archived) continue;
            for (const t of habitTags(h)) counts.set(t, (counts.get(t) ?? 0) + 1);
        }
        return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
    }, [habits]);

    /** Rewrites a tag on every habit that has it (rename, merge into an existing tag, or remove when newTag is empty). */
    const retag = async (oldTag: string, newTag: string | null) => {
        const key = oldTag.toLowerCase();
        const changes = habits
            .filter(h => habitTags(h).some(t => t.toLowerCase() === key))
            .map(h => {
                const tags = normalizeTags(habitTags(h).flatMap(t => (t.toLowerCase() === key ? (newTag ? [newTag] : []) : [t])));
                return { id: h.id, tags, category: tags[0] ?? 'General' };
            });
        const byId = new Map(changes.map(c => [c.id, c]));
        setHabits(prev => prev.map(h => (byId.has(h.id) ? { ...h, ...byId.get(h.id)! } : h)));
        try {
            await Promise.all(changes.map(c => api.habits.update(c.id, { tags: c.tags })));
        } catch (err) {
            console.error(err);
            setError('Failed to update tags');
        }
    };

    const renameTag = (oldTag: string, newTag: string) => retag(oldTag, newTag.trim() || null);
    const removeTag = (tag: string) => retag(tag, null);

    const reorderHabits = async (orderedIds: string[]) => {
        const changed = orderedIds.map((id, order) => ({ id, order })).filter(c => habits.find(h => h.id === c.id)?.order !== c.order);
        const orderById = new Map(orderedIds.map((id, index) => [id, index]));

        // Optimistic update
        setHabits(prev => prev.map(h =>
            orderById.has(h.id) ? { ...h, order: orderById.get(h.id)! } : h
        ));

        try {
            // One reorder at a time, so quick consecutive moves are saved in order
            const saved = reorderQueue.current.then(() => Promise.all(changed.map(c => api.habits.update(c.id, { order: c.order }))));
            reorderQueue.current = saved.catch(() => undefined);
            await saved;
        } catch (err) {
            console.error(err);
            setError('Failed to reorder habits');
        }
    };

    const upsertLocalLog = (habitId: string, date: string, log: HabitLog | null) => {
        setLogs(prev => {
            const others = prev.filter(l => !(l.habitId === habitId && l.date === date));
            return log ? [...others, log] : others;
        });
    };

    // Toggles are sent one at a time so optimistic values (e.g. relapse counts) never race on the server
    const toggleQueue = useRef<Promise<void>>(Promise.resolve());

    const toggleHabitCompletion = (habitId: string, date: string, value: number = 1) => {
        const previous = logs.find(l => l.habitId === habitId && l.date === date) ?? null;

        // Optimistic update: the check responds instantly, rewards arrive with the server response
        upsertLocalLog(habitId, date, value > 0
            ? { ...(previous ?? { id: `temp-${habitId}-${date}`, habitId, date, timestamp: Date.now() }), value }
            : null);

        const run = async () => {
            try {
                const { game, ...result } = await api.logs.toggle(habitId, date, value);
                applyGame(game);

                if (result.deleted) {
                    upsertLocalLog(habitId, date, null);
                } else if (result.id) {
                    upsertLocalLog(habitId, date, result);
                }
            } catch (err) {
                console.error(err);
                upsertLocalLog(habitId, date, previous);
                setError('Failed to toggle completion');
            }
        };

        toggleQueue.current = toggleQueue.current.then(run);
        return toggleQueue.current;
    };

    const getHabitStats = (habitId: string): HabitStats => {
        const habit = habits.find(h => h.id === habitId);
        if (!habit) {
            return { currentStreak: 0, longestStreak: 0, totalCompletions: 0, complianceRate: 0, lastCompletedDate: null };
        }

        const habitLogs = logs.filter(l => l.habitId === habitId);
        const streak = calculateStreak(habit, habitLogs);

        return {
            currentStreak: streak,
            longestStreak: Math.max(streak, calculateLongestStreak(habit, habitLogs)),
            totalCompletions: habitLogs.length,
            complianceRate: 0,
            lastCompletedDate: habitLogs.length > 0 ? habitLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0].date : null
        };
    };

    return (
        <HabitContext.Provider value={{ habits, logs, isLoading, error, addHabit, updateHabit, deleteHabit, toggleHabitCompletion, getHabitStats, allTags, renameTag, removeTag, reorderHabits, daysOff, setDaysOff }}>
            {children}
        </HabitContext.Provider>
    );
};

export const useHabits = () => {
    const context = useContext(HabitContext);
    if (context === undefined) {
        throw new Error('useHabits must be used within a HabitProvider');
    }
    return context;
};

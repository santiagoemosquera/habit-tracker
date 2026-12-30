import { Habit, HabitLog } from '../types';
import { startOfMonth, endOfMonth, eachDayOfInterval, eachWeekOfInterval, isSameDay, getWeek, endOfWeek, isSameMonth, format } from 'date-fns';
import { localDay, parseLocalDate } from './dateHelpers';
import { isActiveOn, isLogSatisfied, timesDone } from '../game/rules';

/**
 * Calculates the compliance percentage for a habit within a given month.
 * 
 * - Daily habits: (Days completed / Total days in month) * 100
 * - Weekly habits: (Weeks meeting goal / Total weeks in month) * 100
 * - Monthly habits: (Met goal ? 100 : 0) -- Simplified
 */
export const calculateMonthlyCompliance = (habit: Habit, logs: HabitLog[], referenceDate: Date = new Date()): number => {
    const monthStart = startOfMonth(referenceDate);
    const monthEnd = endOfMonth(referenceDate);

    // Filter logs for this month
    const monthLogs = logs.filter(l => isSameMonth(parseLocalDate(l.date), referenceDate));

    if (habit.frequency === 'daily') {
        // Only days that already happened (and since the habit exists) count
        const today = new Date();
        const created = habit.createdAt ? parseLocalDate(localDay(habit.createdAt)) : monthStart;
        const days = eachDayOfInterval({ start: monthStart, end: monthEnd })
            .filter(day => day <= today && day >= created && isActiveOn(habit, format(day, 'yyyy-MM-dd')));
        if (days.length === 0) return 0;
        // Count days where target was met
        const successfulDays = days.reduce((count, day) => {
            const log = monthLogs.find(l => isSameDay(parseLocalDate(l.date), day));
            // Check if log exists and meets target
            if (log && isLogSatisfied(habit, log.value)) return count + 1;
            return count;
        }, 0);

        return Math.round((successfulDays / days.length) * 100);
    }
    else if (habit.frequency === 'weekly') {
        const weeks = eachWeekOfInterval({ start: monthStart, end: monthEnd }, { weekStartsOn: 1 });

        const successfulWeeks = weeks.reduce((count, weekStart) => {
            const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });

            const values = logs
                .filter(l => { const d = parseLocalDate(l.date); return d >= weekStart && d <= weekEnd; })
                .map(l => l.value);

            if (timesDone(habit, values) >= (habit.goal || 1)) {
                return count + 1;
            }
            return count;
        }, 0);

        return Math.round((successfulWeeks / weeks.length) * 100);
    }
    else {
        // Monthly
        return timesDone(habit, monthLogs.map(l => l.value)) >= (habit.goal || 1) ? 100 : 0;
    }
};

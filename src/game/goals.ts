// Server-side: loads yearly goals with their metrics and computes progress.
import { db } from '../db/index.js';
import { goals, goalMetrics, goalCheckins, goalMilestones, habits, habitLogs, quests } from '../db/schema.js';
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { WEIGHT_SCALE, average, goalEnd, isLogCompleted, metricProgress, toAttributes } from './rules.js';
import type { Goal, GoalMetric } from '../types/game';

type MetricRow = typeof goalMetrics.$inferSelect;
type HabitRow = typeof habits.$inferSelect;
type LogRow = typeof habitLogs.$inferSelect;

/** Goals with computed metrics and progress. Pass ids to load only some. */
export async function loadGoals(ids?: string[]): Promise<Goal[]> {
    if (ids && ids.length === 0) return [];
    const goalRows = await (ids
        ? db.select().from(goals).where(inArray(goals.id, ids))
        : db.select().from(goals)
    ).orderBy(asc(goals.year), asc(goals.order), asc(goals.createdAt));
    if (goalRows.length === 0) return [];

    const goalIds = goalRows.map(g => g.id);
    const [metrics, linkedQuests] = await Promise.all([
        db.select().from(goalMetrics).where(inArray(goalMetrics.goalId, goalIds)).orderBy(asc(goalMetrics.order), asc(goalMetrics.createdAt)),
        db.select({ id: quests.id, title: quests.title, status: quests.status, goalId: quests.goalId })
            .from(quests).where(inArray(quests.goalId, goalIds)).orderBy(asc(quests.createdAt)),
    ]);

    const metricIds = metrics.map(m => m.id);
    const habitIds = [...new Set(metrics.filter(m => m.kind === 'habit' && m.habitId).map(m => m.habitId!))];
    const years = goalRows.map(g => g.year);
    // Weight progress is measured from the first weigh-in, which can be older than the goal's year
    const from = metrics.some(m => m.habitMode === 'latest') ? '2000-01-01' : `${Math.min(...years)}-01-01`;
    const to = `${Math.max(...years)}-12-31`;

    const [checkins, milestones, habitRows, logs] = await Promise.all([
        metricIds.length ? db.select().from(goalCheckins).where(inArray(goalCheckins.metricId, metricIds))
            .orderBy(asc(goalCheckins.date), asc(goalCheckins.createdAt)) : [],
        metricIds.length ? db.select().from(goalMilestones).where(inArray(goalMilestones.metricId, metricIds))
            .orderBy(asc(goalMilestones.order), asc(goalMilestones.createdAt)) : [],
        habitIds.length ? db.select().from(habits).where(inArray(habits.id, habitIds)) : [],
        habitIds.length ? db.select().from(habitLogs).where(and(
            inArray(habitLogs.habitId, habitIds), gte(habitLogs.date, from), lte(habitLogs.date, to),
        )) : [],
    ]);

    const habitValue = (m: MetricRow, goal: { year: number; deadline: string | null }, habit: HabitRow | undefined, all: LogRow[]) => {
        if (!habit) return 0;
        const yearLogs = all.filter(l => l.habitId === habit.id && l.date >= `${goal.year}-01-01` && l.date <= goalEnd(goal));
        return m.habitMode === 'days'
            ? yearLogs.filter(l => isLogCompleted(habit, l.value)).length
            : yearLogs.reduce((acc, l) => acc + l.value, 0);
    };

    return goalRows.map(goal => {
        const ms: GoalMetric[] = metrics.filter(m => m.goalId === goal.id).map(m => {
            const mCheckins = checkins.filter(c => c.metricId === m.id);
            const mMilestones = milestones.filter(s => s.metricId === m.id);
            let current = 0;
            let progress = 0;
            let startValue = m.startValue;
            let points = mCheckins;
            if (m.kind === 'checklist') {
                current = mMilestones.filter(s => s.done).length;
                progress = mMilestones.length ? current / mMilestones.length : 0;
            } else if (m.kind === 'habit' && m.habitMode === 'latest') {
                points = logs.filter(l => l.habitId === m.habitId && l.value > 0 && l.date <= goalEnd(goal))
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map(l => ({ id: l.date, metricId: m.id, date: l.date, value: l.value / WEIGHT_SCALE, note: null, createdAt: m.createdAt }));
                if (points.length > 0) {
                    startValue = points[0].value;
                    current = points[points.length - 1].value;
                    progress = metricProgress(startValue, m.targetValue, current);
                }
            } else if (m.kind === 'habit') {
                current = habitValue(m, goal, habitRows.find(h => h.id === m.habitId), logs);
                progress = metricProgress(0, m.targetValue, current);
            } else {
                current = mCheckins.length ? mCheckins[mCheckins.length - 1].value : m.startValue;
                progress = metricProgress(m.startValue, m.targetValue, current);
            }
            return {
                ...m,
                kind: m.kind as GoalMetric['kind'],
                habitMode: m.habitMode as GoalMetric['habitMode'],
                startValue, current, progress, checkins: points, milestones: mMilestones,
            };
        });

        const gQuests = linkedQuests.filter(q => q.goalId === goal.id)
            .map(q => ({ id: q.id, title: q.title, status: q.status as 'open' | 'done' }));
        const parts = ms.map(m => m.progress);
        if (gQuests.length > 0) parts.push(gQuests.filter(q => q.status === 'done').length / gQuests.length);

        return {
            ...goal,
            ...(() => {
                const attributes = toAttributes(goal.attributes?.length ? goal.attributes : [goal.attribute]);
                return { attributes, attribute: attributes[0] ?? null };
            })(),
            createdAt: goal.createdAt.toISOString(),
            metrics: ms,
            quests: gQuests,
            progress: average(parts),
        };
    });
}

/** Goals of a given year whose metrics track a habit. */
export async function goalIdsForHabit(habitId: string, year: number) {
    const rows = await db.selectDistinct({ id: goals.id }).from(goals)
        .innerJoin(goalMetrics, eq(goalMetrics.goalId, goals.id))
        .where(and(eq(goalMetrics.habitId, habitId), eq(goals.year, year)));
    return rows.map(r => r.id);
}

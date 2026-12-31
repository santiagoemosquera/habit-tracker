import { db } from '../src/db/index.js';
import { goals, goalMetrics, goalCheckins, goalMilestones, habits } from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import { loadGoals } from '../src/game/goals.js';
import { isWeight, toAttributes } from '../src/game/rules.js';

/** Keeps the legacy single `attribute` in sync with the list of virtues. */
const withVirtues = (fields: Record<string, any>) => {
    if (fields.attributes !== undefined) {
        fields.attributes = toAttributes(Array.isArray(fields.attributes) ? fields.attributes : []);
        fields.attribute = fields.attributes[0] ?? null;
    }
    return fields;
};
import { GameError, deleteGoal, syncGoalRewards } from '../src/game/engine.js';

const GOAL_FIELDS = ['title', 'description', 'year', 'deadline', 'attributes', 'order'] as const;
const METRIC_FIELDS = ['label', 'habitId', 'habitMode', 'startValue', 'targetValue', 'unit', 'order'] as const;
const METRIC_KINDS = ['habit', 'manual', 'checklist'];

const pick = (body: any, keys: readonly string[]) => {
    const out: Record<string, any> = {};
    for (const key of keys) {
        if (body?.[key] !== undefined) out[key] = body[key] === '' ? null : body[key];
    }
    return out;
};

/** A goal belongs to the year of its deadline. */
const checkDeadline = (fields: Record<string, any>) => {
    if (fields.deadline == null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.deadline) || isNaN(Date.parse(fields.deadline))) throw new GameError('Fecha límite inválida');
    fields.year = Number(fields.deadline.slice(0, 4));
};

const num = (v: unknown) => {
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
    if (!isFinite(n)) throw new GameError('Valor numérico inválido');
    return n;
};

async function goalIdOfMetric(metricId: string) {
    const [m] = await db.select({ goalId: goalMetrics.goalId }).from(goalMetrics).where(eq(goalMetrics.id, metricId));
    if (!m) throw new GameError('Métrica no encontrada');
    return m.goalId;
}

async function goalIdOfMilestone(id: string) {
    const [s] = await db.select({ metricId: goalMilestones.metricId }).from(goalMilestones).where(eq(goalMilestones.id, id));
    if (!s) throw new GameError('Hito no encontrado');
    return goalIdOfMetric(s.metricId);
}

async function goalIdOfCheckin(id: string) {
    const [c] = await db.select({ metricId: goalCheckins.metricId }).from(goalCheckins).where(eq(goalCheckins.id, id));
    if (!c) throw new GameError('Registro no encontrado');
    return goalIdOfMetric(c.metricId);
}

async function validateMetric(fields: Record<string, any>, kind: string) {
    if (!METRIC_KINDS.includes(kind)) throw new GameError('Tipo de métrica inválido');
    if (fields.startValue != null) fields.startValue = num(fields.startValue);
    if (fields.targetValue != null) fields.targetValue = num(fields.targetValue);
    if (kind === 'habit') {
        if (!fields.habitId) throw new GameError('Elegí un hábito');
        const [habit] = await db.select().from(habits).where(eq(habits.id, fields.habitId));
        if (!habit) throw new GameError('Hábito no encontrado');
        if (isWeight(habit.unit) && fields.habitMode !== 'days') fields.habitMode = 'latest';
        else fields.habitMode = fields.habitMode === 'days' ? 'days' : 'sum';
        fields.startValue = 0;
        if (!(fields.targetValue > 0)) throw new GameError('La meta tiene que ser mayor a 0');
    }
    if (kind === 'manual' && fields.targetValue == null) throw new GameError('Falta la meta');
    if (kind === 'checklist') {
        fields.targetValue = null;
        fields.startValue = 0;
    }
}

// Single function for yearly goals, their metrics, check-ins and milestones (Vercel Hobby allows max 12 functions).
export default async function handler(req: any, res: any) {
    const { action, id } = req.query;

    try {
        if (req.method === 'GET') {
            return res.status(200).json(await loadGoals());
        }
        if (req.method !== 'POST') {
            return res.status(405).json({ message: 'Method not allowed' });
        }

        const body = req.body ?? {};
        const today: string = body.today;

        // Every change re-checks the goal's 25/50/75/100% rewards and returns the fresh goal
        const respond = async (goalId: string, status = 200) => {
            const game = await syncGoalRewards([goalId], today);
            const [goal] = await loadGoals([goalId]);
            return res.status(status).json({ goal: goal ?? null, game });
        };

        switch (action) {
            case 'create': {
                const fields = withVirtues(pick(body, GOAL_FIELDS));
                if (!fields.title?.trim()) return res.status(400).json({ message: 'Falta el título' });
                fields.year = Number(fields.year) || new Date().getFullYear();
                checkDeadline(fields);
                const [goal] = await db.insert(goals).values(fields as any).returning();
                return respond(goal.id, 201);
            }
            case 'update': {
                const fields = withVirtues(pick(body, GOAL_FIELDS));
                if (fields.year != null) fields.year = Number(fields.year);
                checkDeadline(fields);
                await db.update(goals).set(fields).where(eq(goals.id, id));
                return respond(id);
            }
            case 'delete': {
                const game = await deleteGoal(id);
                return res.status(200).json({ goal: null, game });
            }
            case 'addMetric': {
                const kind = String(body.kind);
                const fields = pick(body, METRIC_FIELDS);
                if (!fields.label?.trim()) return res.status(400).json({ message: 'Falta el nombre de la métrica' });
                await validateMetric(fields, kind);
                const existing = await db.select({ id: goalMetrics.id }).from(goalMetrics).where(eq(goalMetrics.goalId, id));
                const [metric] = await db.insert(goalMetrics).values({ ...fields, kind, goalId: id, order: existing.length } as any).returning();
                if (kind === 'checklist' && Array.isArray(body.milestones)) {
                    const titles = body.milestones.map((t: string) => String(t).trim()).filter(Boolean);
                    if (titles.length) {
                        await db.insert(goalMilestones).values(titles.map((title: string, i: number) => ({ metricId: metric.id, title, order: i })));
                    }
                }
                return respond(id, 201);
            }
            case 'updateMetric': {
                const goalId = await goalIdOfMetric(id);
                const [current] = await db.select().from(goalMetrics).where(eq(goalMetrics.id, id));
                const fields = pick(body, METRIC_FIELDS);
                await validateMetric({ ...current, ...fields }, current.kind);
                if (fields.startValue != null) fields.startValue = num(fields.startValue);
                if (fields.targetValue != null) fields.targetValue = num(fields.targetValue);
                await db.update(goalMetrics).set(fields).where(eq(goalMetrics.id, id));
                return respond(goalId);
            }
            case 'deleteMetric': {
                const goalId = await goalIdOfMetric(id);
                await db.delete(goalMetrics).where(eq(goalMetrics.id, id));
                return respond(goalId);
            }
            case 'checkin': {
                const goalId = await goalIdOfMetric(id);
                await db.insert(goalCheckins).values({
                    metricId: id, date: body.date || today, value: num(body.value), note: body.note || null,
                });
                return respond(goalId, 201);
            }
            case 'deleteCheckin': {
                const goalId = await goalIdOfCheckin(id);
                await db.delete(goalCheckins).where(eq(goalCheckins.id, id));
                return respond(goalId);
            }
            case 'addMilestone': {
                const goalId = await goalIdOfMetric(id);
                const title = String(body.title ?? '').trim();
                if (!title) return res.status(400).json({ message: 'Falta el hito' });
                const existing = await db.select({ id: goalMilestones.id }).from(goalMilestones).where(eq(goalMilestones.metricId, id));
                await db.insert(goalMilestones).values({ metricId: id, title, order: existing.length });
                return respond(goalId, 201);
            }
            case 'toggleMilestone': {
                const goalId = await goalIdOfMilestone(id);
                const [s] = await db.select().from(goalMilestones).where(eq(goalMilestones.id, id));
                await db.update(goalMilestones).set({ done: !s.done, doneAt: s.done ? null : today }).where(eq(goalMilestones.id, id));
                return respond(goalId);
            }
            case 'deleteMilestone': {
                const goalId = await goalIdOfMilestone(id);
                await db.delete(goalMilestones).where(eq(goalMilestones.id, id));
                return respond(goalId);
            }
        }

        return res.status(400).json({ message: 'Unknown action' });
    } catch (error) {
        if (error instanceof GameError) {
            return res.status(400).json({ message: error.message });
        }
        console.error(error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }
}

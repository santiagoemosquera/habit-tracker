import { db } from '../../src/db/index.js';
import { habits, habitLogs } from '../../src/db/schema.js';
import { eq } from 'drizzle-orm';
import { normalizeTags } from '../../src/game/rules.js';

export default async function handler(req: any, res: any) {
    const { id } = req.query;

    if (!id) {
        return res.status(400).json({ message: 'Missing habit ID' });
    }

    try {
        if (req.method === 'PATCH') {
            const updates = { ...req.body };
            // Tags are cleaned server-side; the legacy category mirrors the first tag
            if (Array.isArray(updates.tags)) {
                updates.tags = normalizeTags(updates.tags);
                updates.category = updates.tags[0] ?? 'General';
            }
            const updatedHabit = await db.update(habits)
                .set(updates)
                .where(eq(habits.id, id))
                .returning();

            return res.status(200).json(updatedHabit[0]);
        }

        if (req.method === 'DELETE') {
            await db.delete(habitLogs).where(eq(habitLogs.habitId, id));
            await db.delete(habits).where(eq(habits.id, id));
            return res.status(204).end();
        }

        return res.status(405).json({ message: 'Method not allowed' });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }
}

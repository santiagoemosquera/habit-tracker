ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "attributes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE "goals" SET "attributes" = ARRAY["attribute"] WHERE "attribute" IS NOT NULL AND "attributes" = '{}'::text[];--> statement-breakpoint
-- A goal milestone can now pay into several virtues: one event per virtue
DROP INDEX IF EXISTS "game_events_goal_unique";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "game_events_goal_virtue_unique" ON "game_events" ("source_id", (("meta"->>'threshold')), (coalesce("attribute", ''))) WHERE "type" = 'goal';

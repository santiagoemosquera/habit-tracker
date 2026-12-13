ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE "habits" SET "tags" = ARRAY[regexp_replace("category", '^\s*\d+\.\s*', '')] WHERE "tags" = '{}'::text[] AND "category" IS NOT NULL AND btrim("category") NOT IN ('', 'General', 'Other');--> statement-breakpoint
-- One flat list: keep today's on-screen order (categories alphabetically, then their saved order)
UPDATE "habits" SET "order" = sub.rn FROM (
	SELECT "id", (row_number() OVER (PARTITION BY "kind" ORDER BY "category", "order", "created_at") - 1)::int AS rn FROM "habits"
) sub WHERE "habits"."id" = sub."id";--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"year" integer NOT NULL,
	"attribute" text,
	"order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "goal_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL REFERENCES "goals"("id") ON DELETE CASCADE,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"habit_id" uuid REFERENCES "habits"("id") ON DELETE SET NULL,
	"habit_mode" text,
	"start_value" double precision DEFAULT 0 NOT NULL,
	"target_value" double precision,
	"unit" text,
	"order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "goal_checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"metric_id" uuid NOT NULL REFERENCES "goal_metrics"("id") ON DELETE CASCADE,
	"date" date NOT NULL,
	"value" double precision NOT NULL,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "goal_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"metric_id" uuid NOT NULL REFERENCES "goal_metrics"("id") ON DELETE CASCADE,
	"title" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" date,
	"order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "quests" ADD COLUMN IF NOT EXISTS "goal_id" uuid REFERENCES "goals"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "game_events_goal_unique" ON "game_events" ("source_id", (("meta"->>'threshold'))) WHERE "type" = 'goal';

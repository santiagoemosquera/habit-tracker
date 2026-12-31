-- Optional date the goal has to be reached by (a race day, for example); without it, the end of its year
ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "deadline" date;

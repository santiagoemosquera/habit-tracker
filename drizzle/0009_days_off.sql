-- Personal exceptions to the holiday calendar: off = true (not working that day) or false (working on a holiday)
CREATE TABLE IF NOT EXISTS "days_off" (
	"date" date PRIMARY KEY NOT NULL,
	"off" boolean NOT NULL
);

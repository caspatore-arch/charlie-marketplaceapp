ALTER TABLE "reservations" ADD COLUMN "handoff_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "handoff_locked_until" timestamp with time zone;
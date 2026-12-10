ALTER TABLE "email_codes" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "removed_by_moderator_at" timestamp with time zone;
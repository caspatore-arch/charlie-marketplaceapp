CREATE TABLE IF NOT EXISTS "waitlist_signups" (
	"email" text PRIMARY KEY NOT NULL,
	"source" text DEFAULT 'web' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "signup_sources" (
	"day" text NOT NULL,
	"source" text NOT NULL,
	"signups" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "signup_sources_day_source_pk" PRIMARY KEY("day","source")
);
--> statement-breakpoint
ALTER TABLE "site_visits" ADD COLUMN "source" text DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "site_visits" DROP CONSTRAINT "site_visits_day_platform_pk";--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_day_platform_source_pk" PRIMARY KEY("day","platform","source");

CREATE TYPE "public"."bounty_claim_status" AS ENUM('booked', 'completed', 'cancelled_by_seller', 'cancelled_by_staff', 'no_show', 'declined_at_inspection');--> statement-breakpoint
CREATE TYPE "public"."bounty_status" AS ENUM('active', 'paused', 'retired');--> statement-breakpoint
CREATE TABLE "bounties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campus_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"category" "category" NOT NULL,
	"description" text NOT NULL,
	"accepts" text NOT NULL,
	"min_condition" "condition" NOT NULL,
	"price_cents" integer NOT NULL,
	"image_url" text,
	"quantity_wanted" integer,
	"status" "bounty_status" DEFAULT 'active' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bounties_price_positive" CHECK ("bounties"."price_cents" > 0),
	CONSTRAINT "bounties_quantity_positive" CHECK ("bounties"."quantity_wanted" is null or "bounties"."quantity_wanted" > 0)
);
--> statement-breakpoint
CREATE TABLE "bounty_claim_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"claim_id" uuid NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" uuid,
	"kind" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bounty_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bounty_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"campus_id" uuid NOT NULL,
	"price_cents" integer NOT NULL,
	"condition" "condition" NOT NULL,
	"note" text,
	"shift_id" uuid NOT NULL,
	"spot_id" uuid NOT NULL,
	"meetup_starts_at" timestamp with time zone NOT NULL,
	"status" "bounty_claim_status" DEFAULT 'booked' NOT NULL,
	"paid_recorded_at" timestamp with time zone,
	"paid_recorded_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bounty_claims_price_positive" CHECK ("bounty_claims"."price_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "staff_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campus_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"spot_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_shifts_ends_after_start" CHECK ("staff_shifts"."ends_at" > "staff_shifts"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "bounties" ADD CONSTRAINT "bounties_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounties" ADD CONSTRAINT "bounties_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claim_events" ADD CONSTRAINT "bounty_claim_events_claim_id_bounty_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."bounty_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claim_events" ADD CONSTRAINT "bounty_claim_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claims" ADD CONSTRAINT "bounty_claims_bounty_id_bounties_id_fk" FOREIGN KEY ("bounty_id") REFERENCES "public"."bounties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claims" ADD CONSTRAINT "bounty_claims_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claims" ADD CONSTRAINT "bounty_claims_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claims" ADD CONSTRAINT "bounty_claims_shift_id_staff_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."staff_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claims" ADD CONSTRAINT "bounty_claims_spot_id_meetup_spots_id_fk" FOREIGN KEY ("spot_id") REFERENCES "public"."meetup_spots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bounty_claims" ADD CONSTRAINT "bounty_claims_paid_recorded_by_users_id_fk" FOREIGN KEY ("paid_recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_staff_id_users_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_spot_id_meetup_spots_id_fk" FOREIGN KEY ("spot_id") REFERENCES "public"."meetup_spots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bounties_campus_slug_uq" ON "bounties" USING btree ("campus_id","slug");--> statement-breakpoint
CREATE INDEX "bounties_campus_status_idx" ON "bounties" USING btree ("campus_id","status");--> statement-breakpoint
CREATE INDEX "bounty_claim_events_claim_idx" ON "bounty_claim_events" USING btree ("claim_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "bounty_claims_slot_uq" ON "bounty_claims" USING btree ("shift_id","meetup_starts_at") WHERE "bounty_claims"."status" = 'booked';--> statement-breakpoint
CREATE UNIQUE INDEX "bounty_claims_open_per_seller_uq" ON "bounty_claims" USING btree ("bounty_id","seller_id") WHERE "bounty_claims"."status" = 'booked';--> statement-breakpoint
CREATE INDEX "bounty_claims_seller_idx" ON "bounty_claims" USING btree ("seller_id","created_at");--> statement-breakpoint
CREATE INDEX "bounty_claims_status_idx" ON "bounty_claims" USING btree ("campus_id","status","meetup_starts_at");--> statement-breakpoint
CREATE INDEX "bounty_claims_bounty_idx" ON "bounty_claims" USING btree ("bounty_id","status");--> statement-breakpoint
CREATE INDEX "staff_shifts_campus_idx" ON "staff_shifts" USING btree ("campus_id","ends_at");
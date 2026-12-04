CREATE TABLE "household_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sharing_household_id" uuid NOT NULL,
	"receiving_household_id" uuid,
	"recipes" boolean NOT NULL,
	"meal_plan" boolean NOT NULL,
	"expiry_policy" text NOT NULL,
	"expires_at" timestamp with time zone,
	"invite_token_hash" text NOT NULL,
	"invite_expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "ck_household_shares_shares_something" CHECK ("household_shares"."recipes" OR "household_shares"."meal_plan"),
	CONSTRAINT "ck_household_shares_other_household" CHECK ("household_shares"."receiving_household_id" IS DISTINCT FROM "household_shares"."sharing_household_id")
);
--> statement-breakpoint
ALTER TABLE "household_shares" ADD CONSTRAINT "household_shares_sharing_household_id_households_id_fk" FOREIGN KEY ("sharing_household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_shares" ADD CONSTRAINT "household_shares_receiving_household_id_households_id_fk" FOREIGN KEY ("receiving_household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_household_shares_invite_token_hash" ON "household_shares" USING btree ("invite_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_household_shares_pair" ON "household_shares" USING btree ("sharing_household_id","receiving_household_id") WHERE "household_shares"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_household_shares_receiving" ON "household_shares" USING btree ("receiving_household_id") WHERE "household_shares"."ended_at" IS NULL;
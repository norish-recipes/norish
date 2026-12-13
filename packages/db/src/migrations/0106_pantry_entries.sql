ALTER TABLE "pantry_ingredients" DROP CONSTRAINT "uq_pantry_ingredients_household_ingredient";--> statement-breakpoint
ALTER TABLE "pantry_ingredients" ADD COLUMN "amount" numeric(10, 3);--> statement-breakpoint
ALTER TABLE "pantry_ingredients" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "pantry_ingredients" ADD COLUMN "expiry_date" date;--> statement-breakpoint
ALTER TABLE "pantry_ingredients" ADD COLUMN "run_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_pantry_ingredients_household_ingredient" ON "pantry_ingredients" USING btree ("household_id","ingredient_id");
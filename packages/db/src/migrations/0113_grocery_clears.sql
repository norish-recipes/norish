CREATE TABLE "grocery_clears" (
	"id" uuid PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"undo" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "grocery_clears" ADD CONSTRAINT "grocery_clears_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_grocery_clears_household_id" ON "grocery_clears" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "idx_grocery_clears_created_at" ON "grocery_clears" USING btree ("created_at");
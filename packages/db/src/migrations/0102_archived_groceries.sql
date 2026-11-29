CREATE TABLE "archived_groceries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "archived_groceries" ADD CONSTRAINT "archived_groceries_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_archived_groceries_household_id" ON "archived_groceries" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "idx_archived_groceries_updated_at" ON "archived_groceries" USING btree ("updated_at");
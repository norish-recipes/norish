CREATE TABLE "planned_item_groceries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"planned_item_id" uuid NOT NULL,
	"grocery_id" uuid,
	"recipe_ingredient_id" uuid,
	"name" text,
	"unit" text,
	"amount" double precision,
	"servings" double precision NOT NULL,
	"held" double precision NOT NULL,
	"held_servings" double precision NOT NULL,
	"mixed" boolean DEFAULT false NOT NULL,
	"off" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planned_item_groceries" ADD CONSTRAINT "planned_item_groceries_planned_item_id_planned_items_id_fk" FOREIGN KEY ("planned_item_id") REFERENCES "public"."planned_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_item_groceries" ADD CONSTRAINT "planned_item_groceries_recipe_ingredient_id_recipe_ingredients_id_fk" FOREIGN KEY ("recipe_ingredient_id") REFERENCES "public"."recipe_ingredients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_planned_item_groceries_planned_item_id" ON "planned_item_groceries" USING btree ("planned_item_id");--> statement-breakpoint
CREATE INDEX "idx_planned_item_groceries_grocery_id" ON "planned_item_groceries" USING btree ("grocery_id");--> statement-breakpoint
CREATE INDEX "idx_planned_item_groceries_recipe_ingredient_id" ON "planned_item_groceries" USING btree ("recipe_ingredient_id");
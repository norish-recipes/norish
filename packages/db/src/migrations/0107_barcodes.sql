CREATE TABLE "household_barcodes" (
	"household_id" uuid NOT NULL,
	"code" text NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"ingredient_alias_id" uuid,
	"amount" numeric(10, 3),
	"unit" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_household_barcodes" PRIMARY KEY("household_id","code")
);
--> statement-breakpoint
CREATE TABLE "open_food_facts_products" (
	"code" text PRIMARY KEY NOT NULL,
	"product_name" text,
	"quantity" numeric(10, 3),
	"quantity_unit" text,
	"ingredient_tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household_barcodes" ADD CONSTRAINT "household_barcodes_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_barcodes" ADD CONSTRAINT "household_barcodes_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_barcodes" ADD CONSTRAINT "household_barcodes_ingredient_alias_id_ingredient_aliases_id_fk" FOREIGN KEY ("ingredient_alias_id") REFERENCES "public"."ingredient_aliases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_household_barcodes_ingredient_id" ON "household_barcodes" USING btree ("ingredient_id");--> statement-breakpoint
CREATE INDEX "idx_household_barcodes_ingredient_alias_id" ON "household_barcodes" USING btree ("ingredient_alias_id");
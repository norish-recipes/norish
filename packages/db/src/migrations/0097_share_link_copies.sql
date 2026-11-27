CREATE TABLE "share_link_copies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_link_id" uuid NOT NULL,
	"source_recipe_id" uuid,
	"recipe_id" uuid,
	"cookbook_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_share_link_copies_one_copy" CHECK (num_nonnulls("share_link_copies"."recipe_id", "share_link_copies"."cookbook_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "share_link_copies" ADD CONSTRAINT "share_link_copies_share_link_id_share_links_id_fk" FOREIGN KEY ("share_link_id") REFERENCES "public"."share_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link_copies" ADD CONSTRAINT "share_link_copies_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link_copies" ADD CONSTRAINT "share_link_copies_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "public"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_share_link_copies_share_link_id" ON "share_link_copies" USING btree ("share_link_id");--> statement-breakpoint
CREATE INDEX "idx_share_link_copies_recipe_id" ON "share_link_copies" USING btree ("recipe_id");--> statement-breakpoint
CREATE INDEX "idx_share_link_copies_cookbook_id" ON "share_link_copies" USING btree ("cookbook_id");
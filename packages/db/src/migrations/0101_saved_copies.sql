ALTER TABLE "share_link_copies" RENAME TO "saved_copies";--> statement-breakpoint
ALTER TABLE "saved_copies" DROP CONSTRAINT "ck_share_link_copies_one_copy";--> statement-breakpoint
ALTER TABLE "saved_copies" DROP CONSTRAINT "share_link_copies_share_link_id_share_links_id_fk";
--> statement-breakpoint
ALTER TABLE "saved_copies" DROP CONSTRAINT "share_link_copies_recipe_id_recipes_id_fk";
--> statement-breakpoint
ALTER TABLE "saved_copies" DROP CONSTRAINT "share_link_copies_cookbook_id_cookbooks_id_fk";
--> statement-breakpoint
DROP INDEX "idx_share_link_copies_share_link_id";--> statement-breakpoint
DROP INDEX "idx_share_link_copies_recipe_id";--> statement-breakpoint
DROP INDEX "idx_share_link_copies_cookbook_id";--> statement-breakpoint
DROP INDEX "idx_share_link_copies_source_recipe_id";--> statement-breakpoint
DROP INDEX "idx_share_link_copies_source_cookbook_id";--> statement-breakpoint
ALTER TABLE "saved_copies" ADD CONSTRAINT "saved_copies_share_link_id_share_links_id_fk" FOREIGN KEY ("share_link_id") REFERENCES "public"."share_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_copies" ADD CONSTRAINT "saved_copies_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_copies" ADD CONSTRAINT "saved_copies_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "public"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_saved_copies_share_link_id" ON "saved_copies" USING btree ("share_link_id");--> statement-breakpoint
CREATE INDEX "idx_saved_copies_recipe_id" ON "saved_copies" USING btree ("recipe_id");--> statement-breakpoint
CREATE INDEX "idx_saved_copies_cookbook_id" ON "saved_copies" USING btree ("cookbook_id");--> statement-breakpoint
CREATE INDEX "idx_saved_copies_source_recipe_id" ON "saved_copies" USING btree ("source_recipe_id");--> statement-breakpoint
CREATE INDEX "idx_saved_copies_source_cookbook_id" ON "saved_copies" USING btree ("source_cookbook_id");--> statement-breakpoint
ALTER TABLE "saved_copies" ADD CONSTRAINT "ck_saved_copies_one_copy" CHECK (num_nonnulls("saved_copies"."recipe_id", "saved_copies"."cookbook_id") = 1);
ALTER TABLE "share_link_copies" ALTER COLUMN "share_link_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "share_link_copies" ADD COLUMN "source_cookbook_id" uuid;--> statement-breakpoint
CREATE INDEX "idx_share_link_copies_source_recipe_id" ON "share_link_copies" USING btree ("source_recipe_id");--> statement-breakpoint
CREATE INDEX "idx_share_link_copies_source_cookbook_id" ON "share_link_copies" USING btree ("source_cookbook_id");
ALTER TABLE "share_links" DROP CONSTRAINT "ck_share_links_one_target";--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "planned_item_id" uuid;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_planned_item_id_planned_items_id_fk" FOREIGN KEY ("planned_item_id") REFERENCES "public"."planned_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_share_links_planned_item_id" ON "share_links" USING btree ("planned_item_id");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "ck_share_links_one_target" CHECK (num_nonnulls("share_links"."recipe_id", "share_links"."cookbook_id", "share_links"."planned_item_id") = 1);
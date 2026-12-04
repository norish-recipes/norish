ALTER TABLE "share_links" ALTER COLUMN "recipe_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "cookbook_id" uuid;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_cookbook_id_cookbooks_id_fk" FOREIGN KEY ("cookbook_id") REFERENCES "public"."cookbooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_share_links_cookbook_id" ON "share_links" USING btree ("cookbook_id");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "ck_share_links_one_target" CHECK (num_nonnulls("share_links"."recipe_id", "share_links"."cookbook_id") = 1);
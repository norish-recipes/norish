ALTER TABLE "recipe_shares" RENAME TO "share_links";--> statement-breakpoint
ALTER TABLE "share_links" DROP CONSTRAINT "uq_recipe_shares_token_hash";--> statement-breakpoint
ALTER TABLE "share_links" DROP CONSTRAINT "recipe_shares_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "share_links" DROP CONSTRAINT "recipe_shares_recipe_id_recipes_id_fk";
--> statement-breakpoint
DROP INDEX "idx_recipe_shares_user_id";--> statement-breakpoint
DROP INDEX "idx_recipe_shares_recipe_id";--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_share_links_user_id" ON "share_links" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_share_links_recipe_id" ON "share_links" USING btree ("recipe_id");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "uq_share_links_token_hash" UNIQUE("token_hash");
import { QuerySeed } from "@/components/query-seed";
import { SharedLinkScreen } from "@/features/recipes/shared-link-screen";

/** A recipe of the cookbook a link names, read under the cookbook's token. */
export default async function SharedCookbookRecipePage({
  params,
}: PageProps<"/share/[token]/recipes/[recipeId]">) {
  const { token, recipeId } = await params;

  return (
    <QuerySeed
      reads={(trpc, client) => [
        client.query(trpc.shareLinks.getShared.queryOptions({ token, recipeId })),
      ]}
    >
      <SharedLinkScreen recipeId={recipeId} token={token} />
    </QuerySeed>
  );
}

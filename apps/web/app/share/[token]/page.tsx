import { QuerySeed } from "@/components/query-seed";
import { SharedLinkScreen } from "@/features/recipes/shared-link-screen";

export default async function SharedLinkPage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;

  return (
    <QuerySeed
      reads={(trpc, client) => [client.query(trpc.shareLinks.getShared.queryOptions({ token }))]}
    >
      <SharedLinkScreen recipeId={null} token={token} />
    </QuerySeed>
  );
}

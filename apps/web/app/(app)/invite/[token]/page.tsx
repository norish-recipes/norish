import { ShareInviteScreen } from "@/features/household/share-invite-screen";

export default async function ShareInvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;

  return <ShareInviteScreen token={token} />;
}

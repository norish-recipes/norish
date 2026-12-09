import { QuerySeed } from "@/components/query-seed";

import { DevicePreferencesForVisit } from "@norish/shared-react/reader";

/** Every reader of a link sees the defaults; a change lasts for the visit. */
export default async function ShareLinkLayout({ children, params }: LayoutProps<"/share/[token]">) {
  const { token } = await params;

  return (
    <QuerySeed
      reads={(trpc, client) => [client.query(trpc.shareLinks.publicConfig.queryOptions({ token }))]}
    >
      <DevicePreferencesForVisit>{children}</DevicePreferencesForVisit>
    </QuerySeed>
  );
}

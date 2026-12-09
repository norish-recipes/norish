import { QuerySeed } from "@/components/query-seed";
import { readRequestProfile } from "@/lib/request-profile";

import { DevicePreferencesForVisit } from "@norish/shared-react/reader";
import { deviceBlocks } from "@norish/shared/contracts/zod/device-preferences";

/**
 * A signed-in reader gets their own Device Preferences, a signed-out one the defaults; a change
 * lasts for this link's visit.
 */
export default async function ShareLinkLayout({ children, params }: LayoutProps<"/share/[token]">) {
  const { token } = await params;

  return (
    <QuerySeed
      reads={async (trpc, client) => {
        const config = client.query(trpc.shareLinks.publicConfig.queryOptions({ token }));
        const { userId, preferences } = await readRequestProfile();

        if (userId !== null) {
          client.setQueryData(trpc.user.getDevicePreferences.queryKey(), deviceBlocks(preferences));
        }

        return [config];
      }}
    >
      <DevicePreferencesForVisit key={token}>{children}</DevicePreferencesForVisit>
    </QuerySeed>
  );
}

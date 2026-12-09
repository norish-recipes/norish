import { useQuery } from "@tanstack/react-query";

import { isUpdateAvailable } from "@norish/shared/lib/version";

/** The newest published release; release-candidate tags never count. */
const GITHUB_LATEST_RELEASE_URL =
  "https://api.github.com/repos/norish-recipes/norish/releases/latest";

/** A GitHub read, not a tRPC one: no generated key exists for it. */
const LATEST_VERSION_KEY = ["version", "latest"] as const;

async function fetchLatestVersion(): Promise<string | null> {
  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        Accept: "application/vnd.github+json",
      },
    });

    if (!response.ok) return null;

    const release = (await response.json()) as { tag_name: string };

    return release.tag_name.replace(/^v/, "");
  } catch {
    return null;
  }
}

/** The app's version against the newest release tag. */
export function useVersionQuery(currentVersion: string) {
  const { data: latestVersion, isLoading } = useQuery({
    queryKey: LATEST_VERSION_KEY,
    queryFn: fetchLatestVersion,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });

  const updateAvailable = isUpdateAvailable(currentVersion, latestVersion ?? null);

  return {
    currentVersion,
    latestVersion: latestVersion ?? null,
    updateAvailable,
    releaseUrl: latestVersion
      ? `https://github.com/norish-recipes/norish/releases/tag/v${latestVersion}`
      : null,
    isLoading,
  };
}

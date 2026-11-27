"use client";

import ShareLinksTableCard from "@/components/settings/share-links-table-card";

import { useMyShareLinksQuery, useShareLinkMutations } from "@norish/shared-react/recipes";

export default function ShareLinksCard() {
  const { shares, isLoading } = useMyShareLinksQuery();
  const mutations = useShareLinkMutations(null);

  return (
    <ShareLinksTableCard
      isLoading={isLoading}
      mutations={mutations}
      namespace="settings.user.shareLinks"
      shares={shares}
    />
  );
}

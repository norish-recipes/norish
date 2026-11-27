"use client";

import ShareLinksTableCard from "@/components/settings/share-links-table-card";

import { useAdminShareLinkMutations, useAdminShareLinksQuery } from "@norish/shared-react/recipes";

export default function AdminShareLinksCard() {
  const { shares, isLoading } = useAdminShareLinksQuery();
  const mutations = useAdminShareLinkMutations();

  return (
    <ShareLinksTableCard
      showOwner
      isLoading={isLoading}
      mutations={mutations}
      namespace="settings.admin.shareLinks"
      shares={shares}
    />
  );
}

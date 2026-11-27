import type { ShareLinkSummaryDto } from "@norish/shared/contracts/dto/share-links";

export type ShareLinkAction = "copy" | "revoke" | "reactivate" | "delete";

/** What a share link may be turned into: Copy while it works and Reactivate once revoked, both
 * only with a kept link; revoke while it works; delete always. */
export function shareLinkActions({
  status,
  hasLink,
}: Pick<ShareLinkSummaryDto, "status" | "hasLink">): ShareLinkAction[] {
  switch (status) {
    case "active":
      return hasLink ? ["copy", "revoke", "delete"] : ["revoke", "delete"];
    case "revoked":
      return hasLink ? ["reactivate", "delete"] : ["delete"];
    case "expired":
      return ["delete"];
  }
}

/** Whether revoking a share ends it for good: one whose link was not kept is never reactivated. */
export const revokeIsFinal = ({ hasLink }: Pick<ShareLinkSummaryDto, "hasLink">) =>
  !shareLinkActions({ status: "revoked", hasLink }).includes("reactivate");

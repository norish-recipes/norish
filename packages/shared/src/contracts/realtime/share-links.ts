/**
 * Share Link realtime catalogue: a link's lifecycle, heard by whoever may view what it names,
 * and by its maker's own devices.
 */

import { z } from "zod";

import { ShareLinkLifecycleEventSchema } from "@norish/shared/contracts/zod/share-links";

import { defineRealtimeCatalogue } from "./catalogue";

export const shareLinkEventKinds = [
  "created",
  "updated",
  "revoked",
  "reactivated",
  "deleted",
] as const;

export type ShareLinkEventKind = (typeof shareLinkEventKinds)[number];

export const ShareLinkEventSchema = z.object({
  kind: z.enum(shareLinkEventKinds),
  share: ShareLinkLifecycleEventSchema,
});

export type ShareLinkEvent = z.infer<typeof ShareLinkEventSchema>;

export const shareLinksRealtime = defineRealtimeCatalogue("share-link", {
  /** One event for every share lifecycle transition; `kind` says which. */
  event: { scope: "policy", payload: ShareLinkEventSchema },
  /** Tells the maker's devices a link changed, whoever may view what it names: the link and kind only. */
  myEvent: {
    scope: "user",
    payload: z.object({ kind: z.enum(shareLinkEventKinds), shareId: z.string() }),
  },
});

export type ShareLinksRealtime = typeof shareLinksRealtime;

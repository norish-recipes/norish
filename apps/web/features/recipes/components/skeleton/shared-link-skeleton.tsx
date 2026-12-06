import { Skeleton } from "@heroui/react";

/** A Share Link's page before its kind is known: a banner and a title, which every kind opens with. */
export default function SharedLinkSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-4 pb-10 md:px-6 md:pt-6">
      <Skeleton className="h-48 rounded-2xl md:h-72" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-2/3 max-w-sm rounded-lg" />
        <Skeleton className="h-4 w-24 rounded-lg" />
      </div>
    </div>
  );
}

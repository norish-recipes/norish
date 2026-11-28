import { LinkIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { twMerge } from "tailwind-merge";

/** Another household: the users icon on warm clay, never glass. `invite` is a share not yet
 * taken: the link icon in a dashed outline. */
export function HouseholdMark({
  invite = false,
  size = "md",
}: {
  invite?: boolean;
  size?: "md" | "lg";
}) {
  const Icon = invite ? LinkIcon : UserGroupIcon;

  return (
    <span
      aria-hidden
      className={twMerge(
        "flex shrink-0 items-center justify-center",
        size === "lg" ? "size-16 rounded-[20px]" : "size-9 rounded-[11px]",
        invite
          ? "border-border text-muted border-[1.5px] border-dashed"
          : "bg-household text-household-foreground"
      )}
    >
      <Icon className={size === "lg" ? "size-7" : "size-4.5"} />
    </span>
  );
}

/** What another household shares, marked in place: its name on the same clay, where the heart
 * would be (a shared recipe or cookbook can't be favourited). */
export function SharedFromChip({ name, label }: { name: string; label: string }) {
  return (
    <span
      aria-label={label}
      className="bg-household text-household-foreground inline-flex h-6 max-w-40 items-center gap-1 rounded-full px-2 text-xs font-medium shadow-md"
      role="img"
    >
      <UserGroupIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

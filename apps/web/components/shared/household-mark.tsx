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

import { OnTheListMark } from "@/components/ingredients/on-the-list-mark";
import { IconActionButton } from "@/components/shared/action-button";
import { ShoppingCartIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

/** On a kept food: _On the list_ while a grocery of that same food is still to buy, else the one
 * press that puts it there. */
export function PutOnTheList({
  onTheList,
  onPut,
  className = "",
}: {
  onTheList: boolean;
  onPut: () => void;
  className?: string;
}) {
  const t = useTranslations("groceries.pantry");

  if (onTheList) return <OnTheListMark />;

  return (
    <IconActionButton
      action="add"
      className={`shrink-0 ${className}`}
      icon={ShoppingCartIcon}
      label={t("putOnTheList")}
      size="sm"
      variant="tertiary"
      onPress={onPut}
    />
  );
}

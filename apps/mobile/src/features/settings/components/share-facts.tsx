import React from "react";
import { View } from "react-native";
import { Card, CardRow } from "@/components/card";
import { ChoiceMenu } from "@/components/choice-menu";
import { Ionicons } from "@/components/icon";
import { Pill } from "@/components/pill";
import { Switch } from "@/components/switch";
import { useTokenColor } from "@/hooks/use-token-color";
import { useText } from "@/lib/i18n/use-text";
import { useIntl } from "react-intl";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import type {
  HouseholdShareDto,
  SharedWhatDto as What,
} from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import {
  householdShareTag,
  householdShareWhat,
  SHARE_SETTINGS as SHARES,
  shareText,
  useCanShareRecipes,
  useShareClock,
  SHARE_WORDS as WORDS,
} from "@norish/shared-react/reader";
import { expiryPolicies } from "@norish/shared/lib/expiry-policies";

/** The two switches for what a share opens; under the Everyone policy recipes stay as stored. */
export function WhatSwitches({ what, onChange }: { what: What; onChange: (what: What) => void }) {
  const text = useText();
  const canShareRecipes = useCanShareRecipes();

  return (
    <Card>
      <CardRow
        first
        disabled={!canShareRecipes}
        hint={canShareRecipes ? undefined : text(`${SHARES}.everyoneSeesRecipes`)}
        label={text(`${SHARES}.recipesAndCookbooks`)}
      >
        <Switch
          accessibilityLabel={text(`${SHARES}.recipesAndCookbooks`)}
          disabled={!canShareRecipes}
          isSelected={what.recipes}
          testID="household-share-recipes"
          onSelectedChange={(recipes) => onChange({ ...what, recipes })}
        />
      </CardRow>
      <CardRow label={text(`${WORDS}.what.mealPlan`)}>
        <Switch
          accessibilityLabel={text(`${WORDS}.what.mealPlan`)}
          isSelected={what.mealPlan}
          testID="household-share-meal-plan"
          onSelectedChange={(mealPlan) => onChange({ ...what, mealPlan })}
        />
      </CardRow>
    </Card>
  );
}

/** A card row choosing how long a share runs, its value opening the menu. */
export function DurationRow({
  label,
  value,
  first = false,
  testID,
  onChange,
}: {
  label: string;
  value: ExpiryPolicy;
  first?: boolean;
  testID: string;
  onChange: (policy: ExpiryPolicy) => void;
}) {
  const text = useText();
  const muted = useTokenColor("muted");

  return (
    <ChoiceMenu
      label={label}
      optionLabel={(policy) => text(`${WORDS}.durations.${policy}`)}
      options={expiryPolicies}
      testID={testID}
      value={value}
      onChange={onChange}
    >
      <CardRow first={first} label={label} value={text(`${WORDS}.durations.${value}`)}>
        <Ionicons color={muted} name="chevron-expand" size={16} />
      </CardRow>
    </ChoiceMenu>
  );
}

/** What a share opens, ticked. */
export function CheckedWhat({ share }: { share: What }) {
  const text = useText();
  const accent = useTokenColor("accent-text");
  const rows = [
    ...(share.recipes ? [text(`${SHARES}.recipesAndCookbooks`)] : []),
    ...(share.mealPlan ? [text(`${WORDS}.what.mealPlan`)] : []),
  ];

  return (
    <>
      {rows.map((label, index) => (
        <CardRow key={label} first={index === 0} label={label}>
          <Ionicons color={accent} name="checkmark" size={20} />
        </CardRow>
      ))}
    </>
  );
}

/** An invite's facts: what it shares, for how long, and that its link works once. */
export function InviteFacts({ share }: { share: HouseholdShareDto }) {
  const text = useText();
  const { say } = shareText(useText());
  const shared = householdShareWhat(share).map(say);

  return (
    <Card>
      <CardRow first label={text(`${SHARES}.sharesLabel`)} value={shared.join(", ")} />
      <CardRow
        label={text(`${SHARES}.for`)}
        value={text(`${WORDS}.durations.${share.expiryPolicy}`)}
      />
      <CardRow label={text(`${SHARES}.linkWorks`)} value={text(`${SHARES}.onceFor24Hours`)} />
    </Card>
  );
}

/** A share's tag: an invite's hours left, or Expired; nothing while it runs. */
export function ShareTagPill({ share }: { share: HouseholdShareView }) {
  const { say } = shareText(useText());
  const tag = householdShareTag(share, useShareClock());

  return tag ? (
    <View>
      <Pill size="tag" tone={tag.expired ? "expired" : "default"}>
        {say(tag)}
      </Pill>
    </View>
  ) : null;
}

/** When a share ends, with the Expired tag once it has. */
export function EndsRow({ share, first = false }: { share: HouseholdShareView; first?: boolean }) {
  const text = useText();
  const intl = useIntl();

  return (
    <CardRow
      first={first}
      label={text(`${SHARES}.ends`)}
      value={
        share.expiresAt
          ? intl.formatDate(share.expiresAt, { dateStyle: "medium" })
          : text(`${SHARES}.never`)
      }
    >
      <ShareTagPill share={share} />
    </CardRow>
  );
}

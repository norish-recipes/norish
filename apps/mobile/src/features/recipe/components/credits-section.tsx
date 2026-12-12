import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { Linking, Pressable, Text, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { PillButton } from "@/components/pill-button";
import { UserAvatar } from "@/components/user-avatar";
import { useServerImage } from "@/lib/network/server-url";
import { cookbookRoute } from "@/lib/tab-routes";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import { useLoadedPageRecipe, useRecipeCookbooksQuery } from "@norish/shared-react/recipes";

import { FieldsCard } from "./fields-card";
import { useTint } from "./tint";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** The round disc a row without a picture leads with. */
function CreditDisc({ icon }: { icon: ComponentProps<typeof Ionicons>["name"] }) {
  const [muted] = useThemeColor(["muted"] as const);
  const tint = useTint();

  return (
    <View
      className="bg-default size-8 items-center justify-center rounded-full"
      style={tint ? { backgroundColor: tint.soft } : undefined}
    >
      <Ionicons color={muted} name={icon} size={16} />
    </View>
  );
}

/** One credit: a picture or disc, its text, and an optional end piece. */
function CreditRow({
  lead,
  end,
  children,
}: {
  lead: ReactNode;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View className="min-h-14 flex-row items-center gap-3 py-2">
      {lead}
      <View className="min-w-0 flex-1">{children}</View>
      {end}
    </View>
  );
}

/** Past iOS's largest non-accessibility text size Manage goes under the cookbooks' names. */
const LARGE_TEXT = 1.4;

/** The cookbooks the recipe is in, each opening its page, with Manage at the row's end. */
function CookbooksRow() {
  const intl = useIntl();
  const router = useRouter();
  const recipe = useLoadedPageRecipe();
  const { cookbooks } = useRecipeCookbooksQuery(recipe.id);
  const stacked = useWindowDimensions().fontScale > LARGE_TEXT;

  return (
    <View testID="recipe-cookbooks">
      <CreditRow lead={<CreditDisc icon="book-outline" />}>
        <View className={stacked ? "gap-2" : "flex-row items-center gap-2"}>
          <View className={stacked ? undefined : "flex-1"}>
            <Text className="text-muted text-sm">
              {intl.formatMessage({ id: "recipes.actions.cookbooks" })}
            </Text>
            <View className="flex-row flex-wrap gap-x-1.5">
              {cookbooks.map((cookbook, index) => (
                <Pressable
                  key={cookbook.id}
                  accessibilityRole="link"
                  hitSlop={6}
                  onPress={() => router.push(cookbookRoute(cookbook.id))}
                >
                  <Text className="text-foreground text-base font-semibold">
                    {index < cookbooks.length - 1 ? `${cookbook.title},` : cookbook.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <PillButton
            label={intl.formatMessage({ id: "recipes.cookbooks.manage" })}
            testID="recipe-manage-cookbooks"
            onPress={() =>
              router.push({ pathname: "/add-to-cookbook", params: { recipeId: recipe.id } })
            }
          />
        </View>
      </CreditRow>
    </View>
  );
}

/** Who added the recipe, its cookbooks and where it came from, as rows of one card. */
export function CreditsSection({ fields }: { fields: readonly RecipeField[] }) {
  const intl = useIntl();
  const toImage = useServerImage();
  const { author, createdAt, url } = useLoadedPageRecipe();
  const [muted] = useThemeColor(["muted"] as const);

  return (
    <FieldsCard testID="recipe-credits">
      {fields.includes("author") && author?.name && (
        <CreditRow
          lead={
            <UserAvatar
              className="size-8"
              initialClassName="text-sm"
              name={author.name}
              source={author.image ? toImage(author.image) : null}
            />
          }
        >
          <Text className="text-foreground text-base">
            {intl.formatMessage({ id: "recipes.detail.addedBy" }, { name: author.name })}
          </Text>
          <Text className="text-muted text-sm">
            {intl.formatDate(createdAt, { day: "numeric", month: "short", year: "numeric" })}
          </Text>
        </CreditRow>
      )}
      {fields.includes("cookbooks") && <CookbooksRow />}
      {fields.includes("source") && url && (
        <Pressable
          accessibilityHint={intl.formatMessage({ id: "recipes.detail.viewOriginal" })}
          accessibilityRole="link"
          testID="recipe-source"
          onPress={() => void Linking.openURL(url)}
        >
          <CreditRow
            end={<Ionicons color={muted} name="open-outline" size={16} />}
            lead={<CreditDisc icon="globe-outline" />}
          >
            <Text className="text-muted text-sm">
              {intl.formatMessage({ id: "recipes.detail.source" })}
            </Text>
            <Text className="text-foreground text-base font-semibold">{hostOf(url)}</Text>
          </CreditRow>
        </Pressable>
      )}
    </FieldsCard>
  );
}

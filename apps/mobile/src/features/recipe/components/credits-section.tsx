import type { ComponentProps, ReactNode } from "react";
import React from "react";
import { Linking, Pressable, Text, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { PillButton } from "@/components/pill-button";
import { ServerImage } from "@/components/server-image";
import { UserAvatar } from "@/components/user-avatar";
import { useServerImage } from "@/lib/network/server-url";
import { cookbookRoute } from "@/lib/tab-routes";
import { useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { RecipeField } from "@norish/shared-react/recipes";
import {
  creditValues,
  useCreditImage,
  useLoadedPageRecipe,
  useRecipeCookbooksQuery,
  useShownCookbooks,
} from "@norish/shared-react/recipes";

import { FieldsCard } from "./fields-card";
import { useTint } from "./tint";

/** A credit's picture, with its glyph as the fallback. */
function CreditDisc({
  icon,
  image,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  image?: string | null;
}) {
  const { path, loaded, onLoad, onError } = useCreditImage(image);
  const [muted] = useThemeColor(["muted"] as const);
  const tint = useTint();

  return (
    <View
      className="bg-default size-8 items-center justify-center overflow-hidden rounded-full"
      style={tint ? { backgroundColor: tint.soft } : undefined}
    >
      {path && (
        <ServerImage
          accessibilityElementsHidden
          accessible={false}
          className="absolute inset-0 size-full bg-white"
          path={path}
          style={{ opacity: loaded ? 1 : 0 }}
          onError={onError}
          onLoad={onLoad}
        />
      )}
      {!loaded && <Ionicons color={muted} name={icon} size={16} />}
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

/** The cookbooks the recipe is in, a line each opening its page, with Manage at the row's end. */
function CookbooksRow() {
  const intl = useIntl();
  const router = useRouter();
  const recipe = useLoadedPageRecipe();
  const { cookbooks } = useRecipeCookbooksQuery(recipe.id);
  const { shown, more, showAll } = useShownCookbooks(cookbooks);
  const stacked = useWindowDimensions().fontScale > LARGE_TEXT;

  return (
    <View testID="recipe-cookbooks">
      <CreditRow lead={<CreditDisc icon="book-outline" />}>
        <View className={stacked ? "gap-2" : "flex-row items-center gap-2"}>
          <View className={stacked ? undefined : "flex-1"}>
            <Text className="text-muted text-sm">
              {intl.formatMessage({ id: "recipes.actions.cookbooks" })}
            </Text>
            <View className="items-start gap-1">
              {shown.map((cookbook) => (
                <Pressable
                  key={cookbook.id}
                  accessibilityRole="link"
                  hitSlop={2}
                  onPress={() => router.push(cookbookRoute(cookbook.id))}
                >
                  <Text className="text-foreground text-base font-semibold" numberOfLines={1}>
                    {cookbook.title}
                  </Text>
                </Pressable>
              ))}
              {more > 0 && (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={showAll}>
                  <Text className="text-accent-text text-base font-medium">
                    {intl.formatMessage({ id: "recipes.cookbooks.more" }, { count: more })}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
          <PillButton
            centred={!stacked}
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
  const recipe = useLoadedPageRecipe();
  const { author, source } = creditValues(fields, recipe);
  const [muted] = useThemeColor(["muted"] as const);

  return (
    <FieldsCard testID="recipe-credits">
      {author && (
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
            {intl.formatDate(recipe.createdAt, { day: "numeric", month: "short", year: "numeric" })}
          </Text>
        </CreditRow>
      )}
      {fields.includes("cookbooks") && <CookbooksRow />}
      {source && (
        <Pressable
          accessibilityHint={intl.formatMessage({ id: "recipes.detail.viewOriginal" })}
          accessibilityRole="link"
          testID="recipe-source"
          onPress={() => void Linking.openURL(source.url)}
        >
          <CreditRow
            end={<Ionicons color={muted} name="open-outline" size={16} />}
            lead={<CreditDisc key={source.icon} icon="globe-outline" image={source.icon} />}
          >
            <Text className="text-muted text-sm">
              {intl.formatMessage({ id: "recipes.detail.source" })}
            </Text>
            <Text className="text-foreground text-base font-semibold">{source.host}</Text>
          </CreditRow>
        </Pressable>
      )}
    </FieldsCard>
  );
}

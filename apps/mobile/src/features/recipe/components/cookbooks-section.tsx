import React from "react";
import { Pressable, Text, View } from "react-native";
import { PillButton } from "@/components/pill-button";
import { cookbookRoute } from "@/lib/tab-routes";
import { PILL_TEXT_SCALE } from "@/lib/text-scale";
import { useRouter } from "expo-router";
import { useIntl } from "react-intl";

import { useLoadedPageRecipe, useRecipeCookbooksQuery } from "@norish/shared-react/recipes";

import { SectionCard } from "./section-card";
import { useTint } from "./tint";

/** The cookbooks the recipe is in, as chips that open them; Manage files it into more. */
export function CookbooksSection() {
  const intl = useIntl();
  const router = useRouter();
  const recipe = useLoadedPageRecipe();
  const { cookbooks } = useRecipeCookbooksQuery(recipe.id);
  const tint = useTint();

  if (cookbooks.length === 0) return null;

  return (
    <SectionCard
      right={
        <PillButton
          icon="book-outline"
          label={intl.formatMessage({ id: "recipes.cookbooks.manage" })}
          testID="recipe-manage-cookbooks"
          onPress={() =>
            router.push({
              pathname: "/add-to-cookbook",
              params: { recipeId: recipe.id },
            })
          }
        />
      }
      testID="recipe-cookbooks"
      title={intl.formatMessage({ id: "recipes.cookbooks.cardTitle" })}
    >
      <View className="flex-row flex-wrap gap-2">
        {cookbooks.map((cookbook) => (
          <Pressable
            key={cookbook.id}
            accessibilityRole="link"
            onPress={() => router.push(cookbookRoute(cookbook.id))}
          >
            <View
              className="bg-default min-h-9 justify-center rounded-full px-3.5"
              style={tint ? { backgroundColor: tint.soft } : undefined}
            >
              <Text
                className="text-foreground text-sm font-medium"
                maxFontSizeMultiplier={PILL_TEXT_SCALE}
              >
                {cookbook.title}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </SectionCard>
  );
}

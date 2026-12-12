import React, { use } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@/components/icon";
import { ScreenHeader } from "@/components/screen-header";
import { useCardActions } from "@/hooks/use-card-actions";
import { useCopyHeaderItem } from "@/hooks/use-copy-header-item";
import { useBackHeaderItem } from "@/lib/back-header-item";
import { InSearchContext } from "@/lib/in-search";
import { addRecipesAction } from "@/lib/page-action";
import { useTabScroll } from "@/lib/use-tab-scroll";
import { useWindowLayout } from "@/lib/window-layout";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { CookbookSummaryDTO, PublicCookbookViewDTO } from "@norish/shared/contracts";
import { PlatformProvider, usePlatform } from "@norish/shared-react/platform";
import { NoRightsContext, useDevicePreference, useRights } from "@norish/shared-react/reader";
import {
  sharedCookbookAsPage,
  useCookbookList,
  useCookbookQuery,
  useCookbookTitleEdit,
  useShareLinkSubscription,
} from "@norish/shared-react/recipes";

import { CardList } from "../components/card-list";
import { CookbookHero, CookbookHeroSkeleton } from "../components/cookbook-hero";
import { LibraryCards } from "../components/library-cards";
import { LibraryHeader } from "../components/library-header";
import { LibrarySkeleton } from "../components/library-skeleton";
import { CookbookNoRecipes } from "../components/library-states";
import { RecipeCard } from "../components/recipe-card";
import { useCardActionMenu } from "../hooks/use-card-action-menu";
import { useCookbookCoverPicker } from "../hooks/use-cookbook-cover-picker";
import { COOKBOOK_ACTION_DEFINITIONS, cookbookPageActions } from "../utils/card-actions";

/** What the cookbook page shows until the cookbook is read: the hero's and the cards' shells. */
function CookbookPageSkeleton() {
  const [variant] = useDevicePreference("recipeViewMode");
  const { barSide, sideBar, underSideBar } = useWindowLayout();

  return (
    // As wide as the loaded page's list, under the side bar.
    <View
      className="bg-background flex-1"
      style={{ ...barSide.margin(-sideBar), ...barSide.padding(underSideBar) }}
      testID="cookbook-screen"
    >
      <CookbookHeroSkeleton bleed={barSide.margin(-underSideBar)} />
      <LibraryHeader scoped />
      <LibrarySkeleton variant={variant} />
    </View>
  );
}

function CookbookNotFound() {
  const intl = useIntl();
  const [muted] = useThemeColor(["muted"] as const);

  return (
    <View
      className="bg-background flex-1 items-center justify-center gap-2 px-10"
      testID="cookbook-not-found"
    >
      <Ionicons color={muted} name="book-outline" size={40} />
      <Text className="text-foreground text-xl font-semibold">
        {intl.formatMessage({ id: "recipes.cookbooks.notFound" })}
      </Text>
      <Text className="text-muted text-center text-[15px]">
        {intl.formatMessage({ id: "recipes.cookbooks.notFoundHint" })}
      </Text>
    </View>
  );
}

/** The header's menu: the cookbook's own actions, which the cards' long press shares. */
function useCookbookMenu(cookbook: CookbookSummaryDTO) {
  const router = useRouter();
  const actions = useCardActions();
  const { saveCover, coverDisabled } = useCookbookCover(cookbook);
  const { items } = useCardActionMenu(
    cookbookPageActions(actions.rights(cookbook)),
    (key) => COOKBOOK_ACTION_DEFINITIONS[key],
    {
      addRecipes: () => actions.addRecipes(cookbook),
      rename: () => actions.renameCookbook(cookbook),
      changeCover: saveCover,
      share: () =>
        router.push({ pathname: "/cookbook-share", params: { cookbookId: cookbook.id } }),
      delete: () => actions.deleteCookbook(cookbook, () => router.back()),
    }
  );

  return items.map(({ key, label, icon, destructive, onPress }) => ({
    type: "action" as const,
    label,
    icon: icon ? { type: "sfSymbol" as const, name: icon } : undefined,
    destructive,
    disabled: key === "changeCover" && coverDisabled,
    onPress,
  }));
}

/** Picks a cover and saves it at once; off while Offline, as covers are uploaded. */
function useCookbookCover(cookbook: CookbookSummaryDTO) {
  const { save, coverDisabled } = useCookbookTitleEdit(cookbook);

  return { saveCover: useCookbookCoverPicker((file) => void save(file)), coverDisabled };
}

/** The fade over a cookbook's list, the same at rest and scrolled. */
const COOKBOOK_FADE_HEIGHT = 130;

function CookbookPage({ cookbook }: { cookbook: CookbookSummaryDTO }) {
  const intl = useIntl();
  const { recipes, isLoading, isFetchingNextPage, loadMore } = useCookbookList(cookbook.id);
  const menu = useCookbookMenu(cookbook);
  const shared = useCardActions().rights(cookbook).sharedFrom !== null;
  const copyItem = useCopyHeaderItem(shared ? { kind: "cookbook", id: cookbook.id } : null);
  const scroll = useTabScroll();
  const { barSide, underSideBar } = useWindowLayout();

  useShareLinkSubscription({ kind: "cookbook", id: cookbook.id });

  return (
    <LibraryCards
      cookbook={cookbook}
      empty={<CookbookNoRecipes />}
      fadeHeight={COOKBOOK_FADE_HEIGHT}
      header={
        <>
          <ScreenHeader
            right={[
              ...copyItem,
              ...(menu.length === 0
                ? []
                : [
                    {
                      type: "menu" as const,
                      label: intl.formatMessage({ id: "recipes.cookbooks.options" }),
                      icon: { type: "sfSymbol" as const, name: "ellipsis" as const },
                      identifier: "cookbook-menu",
                      menu: { multiselectable: true, items: menu },
                    },
                  ]),
            ]}
          />
          <CookbookHero bleed={barSide.margin(-underSideBar)} cookbook={cookbook} />
          {cookbook.memberCount > 0 ? <LibraryHeader scoped /> : null}
        </>
      }
      isFetchingNextPage={isFetchingNextPage}
      isLoading={isLoading}
      renderCard={(recipe, { variant, actions, allergies, isFavorite }) => (
        <RecipeCard
          actions={actions}
          allergies={allergies}
          isFavorite={isFavorite(recipe.id)}
          recipe={recipe}
          variant={variant}
        />
      )}
      rowKey={(recipe) => recipe.id}
      rows={recipes}
      scroll={scroll}
      testID="cookbook-screen"
      underSideBar
      onEndReached={loadMore}
    />
  );
}

type SharedCookbookProps = { token: string; id: string; cookbook: PublicCookbookViewDTO };

/** A Share Link's cookbook as it is now, Save, Open copy or Open cookbook in its header; below it
 * the reader holds no rights, and a recipe opens under the same link and server. */
export function SharedCookbookPage(props: SharedCookbookProps) {
  const platform = usePlatform();
  const router = useRouter();
  const { server } = useLocalSearchParams<{ server: string }>();
  const toRecipe = (recipeId: string) =>
    router.push({
      pathname: "/share/[token]/recipes/[recipeId]",
      params: { token: props.token, recipeId, server },
    });

  return (
    <NoRightsContext value>
      <PlatformProvider adapter={{ ...platform, navigation: { ...platform.navigation, toRecipe } }}>
        <SharedCookbookCards {...props} />
      </PlatformProvider>
    </NoRightsContext>
  );
}

function SharedCookbookCards({ token, id, cookbook: view }: SharedCookbookProps) {
  const { cookbook, recipes } = sharedCookbookAsPage(view, id);
  const [variant] = useDevicePreference("recipeViewMode");
  const actions = useCardActions();
  const copyItem = useCopyHeaderItem({ token, recipeId: null });
  const scroll = useTabScroll();

  return (
    <CardList
      empty={<CookbookNoRecipes />}
      fadeHeight={COOKBOOK_FADE_HEIGHT}
      header={
        <>
          <ScreenHeader right={copyItem} />
          <CookbookHero cookbook={cookbook} />
        </>
      }
      query={id}
      renderCard={(recipe, shown) => (
        <RecipeCard
          actions={actions}
          allergies={[]}
          isFavorite={false}
          recipe={recipe}
          variant={shown}
        />
      )}
      rowKey={(recipe) => recipe.id}
      rows={recipes}
      scroll={scroll}
      testID="shared-cookbook-screen"
      variant={variant}
    />
  );
}

/** A cookbook's page: the Library scoped to it, under its cover and title. */
export function CookbookScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = useBackHeaderItem("cookbook-back", () => router.back());
  const { cookbook, isNotFound } = useCookbookQuery(id ?? "");
  const rights = useRights();
  const inSearch = use(InSearchContext);
  const page = isNotFound ? (
    <CookbookNotFound />
  ) : cookbook ? (
    <CookbookPage key={cookbook.id} cookbook={cookbook} />
  ) : (
    <CookbookPageSkeleton />
  );

  // Back in every state: a copy opened from a link is the first screen of its stack.
  return (
    <>
      <ScreenHeader
        action={
          cookbook && rights.of(cookbook).canEdit && !inSearch
            ? addRecipesAction(cookbook.id)
            : null
        }
        left={[back]}
        right={cookbook && !isNotFound ? undefined : []}
      />
      {page}
    </>
  );
}

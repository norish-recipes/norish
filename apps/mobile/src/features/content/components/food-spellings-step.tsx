import React, { useState } from "react";
import { Alert, View } from "react-native";
import { AddField } from "@/components/add-field";
import { CardSlice } from "@/components/card-slice";
import { CountRow } from "@/components/count-row";
import { IconButton } from "@/components/icon-button";
import { FitSheet } from "@/components/sheet";
import { SheetNote } from "@/components/sheet-note";
import { useCancelButton } from "@/hooks/use-cancel-button";
import { edgeAt } from "@/lib/card-edges";
import { useText } from "@/lib/i18n/use-text";

import type { IngredientItem, Spelling } from "@norish/shared-react/ingredients";
import { useIngredientDraft, useIngredientSpellingsQuery } from "@norish/shared-react/ingredients";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { cleanSpelling } from "@norish/shared/lib/spelling-keys";

type Draft = ReturnType<typeof useIngredientDraft>;

/** The spellings with those in `added` first, the last added on top; the rest keep their order. */
export function newestFirst(spellings: Spelling[], added: string[]): Spelling[] {
  const rank = (spelling: Spelling) => added.lastIndexOf(cleanSpelling(spelling.text));

  return [...spellings].sort((a, b) => rank(b) - rank(a));
}

/** Every spelling a food goes by, as its own page of the food's sheet: the field above adds one,
 * tap one to move it, minus to remove it (asking whether it names no food). Each is saved here, at
 * once, apart from the food sheet's Save. */
export function FoodSpellingsStep({
  item,
  draft,
  onBack,
}: {
  item: IngredientItem;
  draft: Draft;
  onBack: () => void;
}) {
  const text = useText();
  const cancel = useCancelButton();
  const { isOffline } = useConnectivity();
  const [typed, setTyped] = useState("");
  // Spellings added on this page, newest last, shown first: the end of a long list is out of sight.
  const [added, setAdded] = useState<string[]>([]);
  // The server sends the viewer's and the household's spellings; the rest are read once asked for.
  const held = useIngredientSpellingsQuery(item.id);
  const aliases = newestFirst(
    draft.hiddenSpellings > 0 ? (held ?? item.aliases) : item.aliases,
    added
  );
  const add = () => {
    const sent = typed;

    void draft.addSpelling(sent).then((went) => {
      if (!went) return;
      setTyped((now) => (now === sent ? "" : now));
      setAdded((now) => [...now, cleanSpelling(sent.trim())]);
    });
  };
  const askJunk = (spelling: Spelling) =>
    Alert.alert(
      text("settings.ingredients.junkTitle", { alias: spelling.text }),
      text("settings.ingredients.junkBody"),
      [
        cancel,
        {
          text: text("settings.ingredients.junkRemove"),
          onPress: () => void draft.removeSpelling(spelling, false),
        },
        {
          text: text("settings.ingredients.junkMark"),
          style: "destructive",
          onPress: () => void draft.removeSpelling(spelling, true),
        },
      ]
    );

  return (
    <FitSheet
      back
      name="food-spellings"
      title={text("settings.ingredients.spellingsSection")}
      onClose={onBack}
    >
      <AddField
        addLabel={text("settings.ingredients.addAlias")}
        addTestID="food-spelling-add"
        autoCapitalize="none"
        canAdd={!isOffline && typed.trim() !== ""}
        placeholder={text("settings.ingredients.addAlias")}
        testID="food-spelling-input"
        value={typed}
        onAdd={add}
        onChangeText={setTyped}
      />
      {isOffline ? <SheetNote>{text("settings.ingredients.offline")}</SheetNote> : null}
      {/* One card: the sheet's body would gap its slices apart. */}
      <View>
        {aliases.map((spelling, index) => (
          <CardSlice key={spelling.id} edge={edgeAt(index, aliases.length)}>
            <CountRow
              name={spelling.text}
              testID={`food-spelling-${spelling.text}`}
              trailing={
                spelling.canRemove ? (
                  <IconButton
                    disabled={isOffline}
                    icon="remove-circle-outline"
                    label={text("settings.ingredients.removeAlias", { alias: spelling.text })}
                    small
                    testID={`food-spelling-remove-${spelling.text}`}
                    tone="danger"
                    onPress={() => askJunk(spelling)}
                  />
                ) : undefined
              }
              onPress={
                spelling.canRemove
                  ? () =>
                      draft.setRelocation({
                        kind: "move",
                        aliasId: spelling.id,
                        text: spelling.text,
                      })
                  : undefined
              }
            />
          </CardSlice>
        ))}
      </View>
    </FitSheet>
  );
}

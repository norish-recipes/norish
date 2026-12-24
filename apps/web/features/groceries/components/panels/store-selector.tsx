"use client";

import type { Key } from "react";
import { PanelPortal } from "@/components/Panel/Panel";
import { storeColorStyle } from "@/features/groceries/components/stores/store-colors";
import { Label, ListBox, Select } from "@heroui/react";

import type { GroceryToAdd } from "@norish/shared-react/groceries";
import type { StoreDto } from "@norish/shared/contracts";

type StoreSelectorProps = {
  stores: StoreDto[];
  selectedStoreId: string | null;
  onSelectionChange: (storeId: string | null) => void;
  /** Label shown above the select */
  label?: string;
  /** Placeholder when nothing is selected */
  placeholder?: string;
  /** Size of the select component */
  size?: "sm" | "md" | "lg";
  /** Text for the "no store" option */
  noStoreLabel?: string;
  /** Description for the "no store" option */
  noStoreDescription?: string;
  /** Whether to show the selector even when there are no stores */
  showWhenEmpty?: boolean;
};

/** The option that leaves the Store to where the grocery went before. */
const AUTOMATIC = "none";
const pickedStoreId = (value: Key | null) =>
  value === null || value === AUTOMATIC ? null : String(value);

/** A Store's colour, then its name. */
function StoreName({ store }: { store: StoreDto }) {
  return (
    <span className="flex min-w-0 items-center gap-2" style={storeColorStyle(store.color)}>
      <span
        aria-hidden
        className="h-2.5 w-2.5 shrink-0 rounded-full bg-(--store-color)"
        data-testid="store-dot"
      />
      <span className="truncate">{store.name}</span>
    </span>
  );
}

/** A Store picker's list: the automatic choice, then the Stores in the household's order. */
function StoreOptions({
  stores,
  automaticLabel,
  muted,
}: {
  stores: StoreDto[];
  automaticLabel: string;
  muted: boolean;
}) {
  return (
    <PanelPortal>
      <Select.Popover>
        <ListBox>
          <ListBox.Item id={AUTOMATIC} textValue={automaticLabel}>
            <span className={muted ? "text-muted" : ""}>{automaticLabel}</span>
            <ListBox.ItemIndicator />
          </ListBox.Item>
          {[...stores]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((store) => (
              <ListBox.Item key={store.id} id={store.id} textValue={store.name}>
                <StoreName store={store} />
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
        </ListBox>
      </Select.Popover>
    </PanelPortal>
  );
}

/** A row's own Store as a small button, opening the same picker: `label` where it goes to none, the
 * automatic choice while the server has not said. */
export function RowStoreSelector({
  stores,
  line: { store, storeId },
  label,
  noneLabel,
  automaticLabel,
  onSelectionChange,
}: {
  stores: StoreDto[];
  line: Pick<GroceryToAdd, "store" | "storeId">;
  label: string;
  /** Read aloud where it has none. */
  noneLabel: string;
  automaticLabel: string;
  onSelectionChange: (storeId: string | null) => void;
}) {
  if (stores.length === 0) return null;

  return (
    <Select
      aria-label={label}
      className="w-fit max-w-1/2 shrink-0"
      value={storeId ?? AUTOMATIC}
      variant="secondary"
      onChange={(value) => onSelectionChange(pickedStoreId(value))}
    >
      <Select.Trigger
        className="bg-surface min-h-9 items-center rounded-full py-1 text-sm"
        data-testid="row-store"
      >
        <Select.Value className="flex min-w-0 items-center">
          {() =>
            store ? (
              <StoreName store={store} />
            ) : store === undefined ? (
              <span className="text-muted truncate">{automaticLabel}</span>
            ) : (
              <span className="text-muted">
                <span aria-hidden>{label}</span>
                <span className="sr-only">{noneLabel}</span>
              </span>
            )
          }
        </Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <StoreOptions muted automaticLabel={automaticLabel} stores={stores} />
    </Select>
  );
}

export function StoreSelector({
  stores,
  selectedStoreId,
  onSelectionChange,
  label = "Store",
  placeholder = "Select a store",
  size = "md",
  noStoreLabel = "Auto detect from history",
  noStoreDescription,
  showWhenEmpty = false,
}: StoreSelectorProps) {
  // Don't render if no stores and showWhenEmpty is false
  if (stores.length === 0 && !showWhenEmpty) {
    return null;
  }

  return (
    <Select
      fullWidth
      placeholder={placeholder}
      value={selectedStoreId ?? AUTOMATIC}
      variant="secondary"
      onChange={(value) => onSelectionChange(pickedStoreId(value))}
    >
      <Label>{label}</Label>
      <Select.Trigger className={`${size === "sm" ? "min-h-10" : "min-h-12"} items-center`}>
        <Select.Value className="flex items-center" />
        <Select.Indicator />
      </Select.Trigger>
      <StoreOptions
        automaticLabel={noStoreDescription ?? noStoreLabel}
        muted={noStoreDescription !== undefined}
        stores={stores}
      />
    </Select>
  );
}

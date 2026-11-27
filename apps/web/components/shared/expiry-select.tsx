"use client";

import { PanelPortal } from "@/components/Panel/Panel";
import { Label, ListBox, Select } from "@heroui/react";

import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import { shareLinkExpiryPolicies } from "@norish/shared/contracts/zod/share-links";

const isPolicy = (value: unknown): value is ExpiryPolicy =>
  shareLinkExpiryPolicies.some((policy) => policy === value);

/**
 * How long a link or a share runs, inside a Panel. Its own component so the portal container is
 * read from inside the Panel: a hook called in the Panel's parent sees no panel at all.
 */
export function ExpirySelect({
  label,
  value,
  optionLabel,
  onChange,
}: {
  label: string;
  value: ExpiryPolicy;
  optionLabel: (policy: ExpiryPolicy) => string;
  onChange: (policy: ExpiryPolicy) => void;
}) {
  return (
    <Select
      className="flex-1"
      placeholder={label}
      value={value}
      onChange={(selected) => {
        if (isPolicy(selected)) onChange(selected);
      }}
    >
      <Label>{label}</Label>
      <Select.Trigger className="min-h-10">
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <PanelPortal>
        <Select.Popover>
          <ListBox>
            {shareLinkExpiryPolicies.map((policy) => (
              <ListBox.Item key={policy} id={policy} textValue={optionLabel(policy)}>
                <Label>{optionLabel(policy)}</Label>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </PanelPortal>
    </Select>
  );
}

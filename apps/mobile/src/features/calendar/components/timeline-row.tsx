import type { Edge } from "@/lib/card-edges";
import type { ReactNode } from "react";
import React from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { CardSlice, ItemSlice } from "@/components/card-slice";
import { DayTitle, formatDay } from "@/components/day-card";
import { DragPressable, useIsCarried, useIsLifted } from "@/components/drag-list/drag-list";
import { SharedFromMark } from "@/components/household-mark";
import { Ionicons } from "@/components/icon";
import { PlannedThumb } from "@/components/planned-thumb";
import { spokenLabel } from "@/lib/spoken-label";
import { useThemeColor } from "heroui-native";
import { useIntl } from "react-intl";

import type { EntryMark } from "@norish/shared-react/calendar";
import { usePlannedItemText, usePlanRights } from "@norish/shared-react/calendar";
import { ownServings, slotTranslationKeys } from "@norish/shared-react/calendar/todays-meals";

import type { TimelineHeading, TimelineItem } from "../utils/timeline-rows";
import {
  dayHeaderHeight,
  itemHeight,
  itemLineHeight,
  slotLabelHeight,
  TIMELINE,
} from "../utils/timeline-rows";

// The room above and below a carried item's line inside its pill.
const LIFTED_PAD = 10;

/** Today's ring, drawn over each of its card's slices: the sides, and the top or bottom at its ends. */
function TodayRing({ edge }: { edge: Edge }) {
  return (
    <View
      className={`border-accent-text/55 absolute inset-0 border-x-2 ${edge.top ? "rounded-t-3xl border-t-2" : ""} ${edge.bottom ? "rounded-b-3xl border-b-2" : ""}`}
      pointerEvents="none"
    />
  );
}

/** A day card's top: the date, Today named, and the add that opens add-to-day; none on another
 * household's plan (no `onAdd`). */
export function DayHeadingRow({
  heading,
  onAdd,
}: {
  heading: Extract<TimelineHeading, { type: "day" }>;
  onAdd?: () => void;
}) {
  const intl = useIntl();
  const { fontScale } = useWindowDimensions();
  const [foreground] = useThemeColor(["foreground"] as const);
  const day = formatDay(intl, heading.date);
  const edge = { top: true, bottom: heading.empty };

  return (
    <CardSlice edge={edge} gap={heading.gap} separated={false}>
      <View
        className="flex-row items-center gap-2 px-4"
        style={{ marginTop: TIMELINE.dayTop, height: dayHeaderHeight(fontScale) }}
        testID={`calendar-day-${heading.dayKey}`}
      >
        <DayTitle
          after="text-base leading-6"
          date={heading.date}
          isToday={heading.isToday}
          title="text-xl leading-7"
        />
        {onAdd ? (
          <Pressable
            accessibilityLabel={intl.formatMessage({ id: "calendar.panel.addToDay" }, { day })}
            accessibilityRole="button"
            className="bg-default size-9 items-center justify-center rounded-full"
            hitSlop={4}
            testID={`calendar-add-${heading.dayKey}`}
            onPress={onAdd}
          >
            <Ionicons color={foreground} name="add" size={20} />
          </Pressable>
        ) : (
          // The row keeps its height without the add.
          <View className="size-9" />
        )}
        {heading.empty ? null : (
          <View className="bg-separator absolute inset-x-[18px] bottom-0 h-px" />
        )}
      </View>
      {heading.empty ? <View style={{ height: TIMELINE.emptyBottom }} /> : null}
      {heading.isToday ? <TodayRing edge={edge} /> : null}
    </CardSlice>
  );
}

/** A filled slot's label inside its day's card. */
export function SlotLabelRow({ heading }: { heading: Extract<TimelineHeading, { type: "slot" }> }) {
  const intl = useIntl();
  const { fontScale } = useWindowDimensions();
  const edge = { top: false, bottom: false };

  return (
    <CardSlice edge={edge} separated={false}>
      <View className="justify-end px-4 pb-2" style={{ height: slotLabelHeight(fontScale) }}>
        <Text className="text-muted text-[13px] leading-[18px]">
          {intl.formatMessage({ id: `common.slots.${slotTranslationKeys[heading.slot]}` })}
        </Text>
      </View>
      {heading.isToday ? <TodayRing edge={edge} /> : null}
    </CardSlice>
  );
}

/** An entry's chip: a solid accent one naming both households for an own entry joined with a
 * shared one, else the shared plan's household. */
function EntryChip({ mark }: { mark: EntryMark }) {
  const intl = useIntl();

  if (mark.kind === "shared") return <SharedFromMark inline household={mark.household} />;

  return (
    <View className="bg-accent h-6 max-w-40 flex-row items-center rounded-full px-2">
      <Text className="text-accent-foreground text-xs font-medium" numberOfLines={1}>
        {intl.formatMessage({ id: "calendar.plans.withHousehold" }, { name: mark.household.name })}
      </Text>
    </View>
  );
}

/** A planned item: its photo or a note's tile, its name and details; a tap opens it (`onOpen`), a
 * hold lifts the reader's own. Its chip and ring come from the calendar's rights answer. */
export function PlannedItemRow({ row, onOpen }: { row: TimelineItem; onOpen?: () => void }) {
  const { fontScale } = useWindowDimensions();
  const { title, subtitle } = usePlannedItemText()(row.item);
  const { mark, ringed } = usePlanRights().ofEntry(row.item);
  const chip = mark ? <EntryChip mark={mark} /> : null;

  const lifted = useIsLifted();
  const carried = useIsCarried();
  const edge = { top: false, bottom: row.lastOfDay };
  const line = itemLineHeight(fontScale);
  const lineTop = row.firstInSlot ? 0 : TIMELINE.itemGap;
  // The carried pill pads its line evenly; the faded copy keeps the row's layout.
  const size = carried
    ? { height: line + 2 * LIFTED_PAD, justifyContent: "center" as const }
    : { height: itemHeight(row, fontScale), paddingTop: lineTop };

  const slice = (
    <ItemSlice edge={edge} separated={false}>
      <DragPressable
        accessibilityLabel={spokenLabel(title, subtitle)}
        accessibilityRole={onOpen ? "button" : "text"}
        className="justify-start px-4"
        style={size}
        testID={`calendar-item-${row.item.id}`}
        onPress={onOpen}
      >
        <PlannedItemLine
          height={line}
          mark={chip}
          ownServings={ownServings(row.item) !== undefined}
          subtitle={subtitle}
          title={title}
        >
          <PlannedThumb
            className={`size-[52px] rounded-[14px] ${ringed ? "border-household border-2" : ""}`}
            item={row.item}
          />
        </PlannedItemLine>
      </DragPressable>
      {row.isToday && !lifted ? <TodayRing edge={edge} /> : null}
    </ItemSlice>
  );

  // The settle lands the carried card's top on the cell's, so its line meets the row's line there.
  return carried ? <View style={{ marginTop: lineTop - LIFTED_PAD }}>{slice}</View> : slice;
}

/** The details with their first part, the servings, on a chip. */
function ServingsChipLine({ subtitle }: { subtitle: string }) {
  const [servings, ...rest] = subtitle.split(" / ");

  return (
    <View className="flex-row items-center gap-1">
      <View className="bg-default rounded-full px-2">
        <Text className="text-foreground text-[13px] leading-5 font-medium">{servings}</Text>
      </View>
      {rest.length > 0 ? (
        <Text className="text-muted shrink text-sm leading-5" numberOfLines={1}>
          / {rest.join(" / ")}
        </Text>
      ) : null}
    </View>
  );
}

/** A planned item's thumbnail, name and details on one line, `height` tall. */
function PlannedItemLine({
  title,
  subtitle,
  height,
  mark,
  ownServings = false,
  children,
}: {
  title: string;
  subtitle: string | null;
  /** The meal's servings, the subtitle's first part, stand out as a chip. */
  ownServings?: boolean;
  height: number;
  /** A chip at the line's end: the household of a shared entry. */
  mark?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View className="flex-row items-center gap-3.5" style={{ height }}>
      {children}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-foreground text-[17px] leading-[22px]" numberOfLines={1}>
          {title}
        </Text>
        {subtitle && ownServings ? (
          <ServingsChipLine subtitle={subtitle} />
        ) : subtitle ? (
          <Text className="text-muted text-sm leading-5" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {mark}
    </View>
  );
}

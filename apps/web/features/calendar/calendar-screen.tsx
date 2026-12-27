"use client";

import { useEffect, useRef, useState } from "react";
import MiniGroceries from "@/components/Panel/consumers/mini-groceries";
import MiniRecipes from "@/components/Panel/consumers/mini-recipes";
import ShareLinkPanel from "@/components/share-link-panel";
import { PlanToggle } from "@/features/calendar/components/header/plan-toggle";
import { EditNotePanel } from "@/features/calendar/components/panels/edit-note-panel";
import { EditPlannedRecipePanel } from "@/features/calendar/components/panels/edit-planned-recipe-panel";
import { DesktopTimeline } from "@/features/calendar/components/timeline/desktop-timeline";
import { MobileTimeline } from "@/features/calendar/components/timeline/mobile-timeline";
import { useIsMobile } from "@/hooks/use-is-mobile";

import type { PlannedItemFromQuery, Slot } from "@norish/shared/contracts";
import {
  CalendarRangeProvider,
  useCalendarSubscription,
  usePlannedItem,
  usePlannedRecipe,
} from "@norish/shared-react/calendar";
import { useToday } from "@norish/shared-react/reader";
import { useShareLinkSubscription } from "@norish/shared-react/recipes";
import { parseDateKey } from "@norish/shared/lib/helpers";

function CalendarScreenContent({ day }: { day?: string }) {
  const [miniRecipesOpen, setMiniRecipesOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [selectedSlot, setSelectedSlot] = useState<Slot | undefined>(undefined);
  const pendingMiniRecipesScrollYRef = useRef<number | null>(null);
  const restoreMiniRecipesScrollTimerRef = useRef<number | null>(null);

  // Note editing state
  const [editingNote, setEditingNote] = useState<PlannedItemFromQuery | null>(null);

  // Recipe editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  // As the plan holds it now; its panel closes once it is deleted or a note.
  const { item: editingRecipe, gone: editingGone } = usePlannedItem(editingId);

  if (editingId && (editingGone || editingRecipe?.itemType === "note")) setEditingId(null);
  // Kept once closed, so the panel can animate out.
  const [groceries, setGroceries] = useState<{
    item: PlannedItemFromQuery;
    servings: number | undefined;
    open: boolean;
  }>();
  const [sharingId, setSharingId] = useState<string | null>(null);
  // The item as the plan holds it now; its share panel closes once it is deleted or a note.
  const { planned: sharingRecipe, gone: sharingGone } = usePlannedRecipe(sharingId);
  const shareTarget = sharingId ? { kind: "plannedRecipe" as const, id: sharingId } : null;

  if (sharingId && sharingGone) setSharingId(null);
  useShareLinkSubscription(shareTarget);

  const isDesktop = !useIsMobile();

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && restoreMiniRecipesScrollTimerRef.current !== null) {
        window.clearTimeout(restoreMiniRecipesScrollTimerRef.current);
      }
    };
  }, []);

  const restoreMiniRecipesScroll = () => {
    if (typeof window === "undefined") return;

    const scrollY = pendingMiniRecipesScrollYRef.current;

    if (scrollY === null) return;

    pendingMiniRecipesScrollYRef.current = null;

    const restore = () => {
      window.scrollTo({
        top: scrollY,
        behavior: "auto",
      });
    };

    if (restoreMiniRecipesScrollTimerRef.current !== null) {
      window.clearTimeout(restoreMiniRecipesScrollTimerRef.current);
    }

    requestAnimationFrame(restore);
    restoreMiniRecipesScrollTimerRef.current = window.setTimeout(() => {
      restore();
      restoreMiniRecipesScrollTimerRef.current = null;
    }, 550);
  };

  const handleMiniRecipesOpenChange = (open: boolean) => {
    setMiniRecipesOpen(open);

    if (!open) {
      restoreMiniRecipesScroll();
    }
  };

  const handleAddItem = (dateKey: string, slot: Slot) => {
    if (typeof window !== "undefined") {
      if (restoreMiniRecipesScrollTimerRef.current !== null) {
        window.clearTimeout(restoreMiniRecipesScrollTimerRef.current);
        restoreMiniRecipesScrollTimerRef.current = null;
      }

      pendingMiniRecipesScrollYRef.current = window.scrollY;
    }

    setSelectedDate(parseDateKey(dateKey));
    setSelectedSlot(slot);
    setMiniRecipesOpen(true);
  };

  const TimelineComponent = isDesktop ? DesktopTimeline : MobileTimeline;

  return (
    <>
      <PlanToggle />
      <TimelineComponent
        landOn={day}
        onAddItem={handleAddItem}
        onNoteClick={setEditingNote}
        onRecipeClick={(item) => setEditingId(item.id)}
      />

      {/* Mini recipes panel for adding items */}
      <MiniRecipes
        date={selectedDate}
        open={miniRecipesOpen}
        slot={selectedSlot}
        onOpenChange={handleMiniRecipesOpenChange}
      />

      {/* Edit note panel */}
      {editingNote && (
        <EditNotePanel
          key={editingNote.id}
          note={editingNote}
          open={!!editingNote}
          onOpenChange={(open) => {
            if (!open) setEditingNote(null);
          }}
        />
      )}

      {/* Edit planned recipe panel */}
      {editingRecipe && (
        <EditPlannedRecipePanel
          key={editingRecipe.id}
          item={editingRecipe}
          open
          onOpenChange={(open) => {
            if (!open) setEditingId(null);
          }}
          onGroceries={(servings) => {
            setEditingId(null);
            setGroceries({ item: editingRecipe, servings, open: true });
          }}
          onShare={() => {
            setEditingId(null);
            setSharingId(editingRecipe.id);
          }}
        />
      )}

      {groceries?.item.recipeId && (
        <MiniGroceries
          // Its scaler starts at this meal's servings, not the last meal's of the recipe.
          key={groceries.item.id}
          initialServings={groceries.servings ?? groceries.item.recipeServings ?? 1}
          open={groceries.open}
          originalServings={groceries.item.recipeServings ?? 1}
          plannedItemId={groceries.item.id}
          recipeId={groceries.item.recipeId}
          onOpenChange={(open) => setGroceries((current) => current && { ...current, open })}
        />
      )}

      {sharingRecipe && shareTarget && (
        <ShareLinkPanel
          open
          name={sharingRecipe.recipeName ?? ""}
          target={shareTarget}
          onOpenChange={(open) => {
            if (!open) setSharingId(null);
          }}
        />
      )}
    </>
  );
}

/** The calendar, opening on today, or on the weeks around `day` (`YYYY-MM-DD`). */
export function CalendarScreen({ day }: { day?: string }) {
  // The server's reading of today while hydrating, so the range asked for is the seeded one.
  const today = useToday();

  useCalendarSubscription();

  return (
    // Keyed on the day, so a new `?day=` opens a fresh range and lands again.
    <CalendarRangeProvider key={day ?? ""} landOn={day} today={today}>
      <CalendarScreenContent day={day} />
    </CalendarRangeProvider>
  );
}

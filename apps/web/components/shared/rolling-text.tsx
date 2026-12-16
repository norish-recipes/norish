"use client";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { AnimatePresence, motion } from "motion/react";

import { leftToRightRuns, slotDirection, toSlots } from "@norish/shared/lib/rolling-slots";

/** The roll, slow enough to read as one thing moving rather than as a flicker. */
const ROLL_TRANSITION = { duration: 0.42, ease: [0.22, 0.61, 0.36, 1] } as const;

type RollingTextProps = {
  /** The rendered value. A change to it is what rolls the slots. */
  value: string;
  /** Which way the slots travel: up when the value moved forward. */
  isRising: boolean;
  /**
   * Which end the slots are keyed from.
   *
   * A number grows leftwards, so its slots key from the right and 400 → 1000
   * rolls what actually changed rather than shifting every digit one place. A
   * word grows rightwards, so its slots key from the left and two words
   * sharing a first letter leave it standing still.
   */
  keyFrom?: "left" | "right";
  /**
   * How many slots to render, whatever this value's own length is.
   *
   * A slot that only exists for the longer of two values is created when that
   * value arrives, and a slot created now cannot roll — its own presence
   * animation is its first render, so the character simply appears. "Your
   * library" to "Your cookbooks" rolled seven letters and popped the "ks",
   * which reads as a glitch on the end of a word.
   *
   * Holding the count at the longest value the caller can show means no slot
   * is ever created or destroyed: the extra ones stand empty and roll a space
   * out of the way when a longer value arrives. Callers with one fixed width
   * — the three Library headings — pass it; callers whose values have no
   * bound leave it out.
   */
  slots?: number;
  /**
   * Read aloud in place of the slots.
   *
   * Splitting a value across slots would have anything reading it say "five,
   * zero, zero", so callers that have nothing else naming the value pass it
   * here and the slots are hidden. Callers that name it on an ancestor —a
   * heading with its own label — leave this out, and the slots stay the only
   * copy of the text in the DOM.
   */
  srValue?: string;
  className?: string;
};

/** Joining scripts (Arabic and its forms, Syriac, Thaana, N'Ko, Mongolian, Indic): split into
 * one slot per character, each letter would show in its isolated form. */
const JOINING_SCRIPT = /[\u0600-\u08FF\u0900-\u0DFF\u1800-\u18AF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * Text whose characters roll rather than repaint, the way an odometer does.
 *
 * A character that did not change stays perfectly still, and the ones that did
 * travel in the direction the value moved. That is what makes two values read
 * as the same thing moving rather than as one being swapped for another —
 * which is the whole reason a repaint feels like a flicker.
 *
 * Only the part that actually changes belongs in here. Rolling the word beside
 * it — the "servings" in "4 servings", the "Your" in "Your recipes" — animates
 * something that did not change, and that reads as a glitch rather than as a
 * value moving.
 */
export function RollingText({
  value,
  isRising,
  keyFrom = "right",
  slots,
  srValue,
  className = "",
}: RollingTextProps) {
  const prefersReducedMotion = usePrefersReducedMotion();

  if (prefersReducedMotion) {
    return <span className={className}>{value}</span>;
  }

  // A joining script rolls as one whole slot, so its letters keep their shapes.
  if (JOINING_SCRIPT.test(value)) {
    return (
      <span className={`relative inline-flex overflow-hidden ${className}`}>
        {srValue && <span className="sr-only">{srValue}</span>}
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={value}
            animate={{ y: "0%" }}
            aria-hidden={Boolean(srValue) || undefined}
            className="whitespace-pre"
            exit={{ y: isRising ? "-100%" : "100%" }}
            initial={{ y: isRising ? "100%" : "-100%" }}
            transition={ROLL_TRANSITION}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
    );
  }

  const characters = toSlots(value, slots, keyFrom);
  const direction = slotDirection(value);
  // A right-to-left row lays its slots out from the right, so a number inside a Hebrew label
  // ("12 מנות") would read "21". `order` puts its digits back left to right while each slot keeps
  // its place in the DOM, and so its key and its roll.
  const order = characters.map((_, index) => index);

  if (direction === "rtl") {
    for (const [start, end] of leftToRightRuns(characters)) {
      for (let index = start; index < end; index += 1) order[index] = start + end - 1 - index;
    }
  }
  // Whether the *value* is split, not the padded row: a one-character value
  // padded out to four slots is still read as one character.
  const isSplit = [...value].length > 1;
  const hideSlots = Boolean(srValue) && isSplit;

  // A flex row runs the page's way, so its direction comes from the value instead: on a Hebrew
  // page "25" would read "52", and a Hebrew word on any other page would read backwards.
  return (
    <span className={`inline-flex ${className}`} dir={direction}>
      {hideSlots && <span className="sr-only">{srValue}</span>}

      {characters.map((character, index) => (
        <span
          // A slot is its place in the row, counted from the side the value grows on,
          // so a changing character rolls in place rather than the row re-mounting.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          key={keyFrom === "right" ? characters.length - index : index}
          aria-hidden={hideSlots || undefined}
          className="relative inline-flex overflow-hidden"
          style={direction === "rtl" ? { order: order[index] } : undefined}
        >
          {/* `popLayout` takes the outgoing character out of flow, so the slot
              is sized by the incoming one and the two cross inside it. */}
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={character}
              animate={{ y: "0%" }}
              exit={{ y: isRising ? "-100%" : "100%" }}
              initial={{ y: isRising ? "100%" : "-100%" }}
              transition={ROLL_TRANSITION}
            >
              {/* A space alone in a slot collapses, so it is held open by a
                  non-breaking one. */}
              {character === " " ? " " : character}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

"use client";

import { useRef, useState } from "react";
import { HeartIcon } from "@heroicons/react/16/solid";
import { AnimatePresence, motion } from "motion/react";

type DoubleTapContainerProps = {
  /** What the button draws. It holds no control: one over it is drawn beside it. */
  children?: React.ReactNode;
  onDoubleTap: () => void;
  onSingleTap?: () => void;
  doubleTapEnabled?: boolean;
  disabled?: boolean;
  className?: string;
  debounceMs?: number;
};

/** Whether a press landed on this button, not on a control or a panel React nests in it. */
const isOwnPress = ({ target, currentTarget }: React.SyntheticEvent) =>
  (target as Element).closest("a, button, input, textarea, [tabindex]") === currentTarget;

/** A button that tells one press from two, with a heart over it after two. */
export default function DoubleTapContainer({
  children,
  onDoubleTap,
  onSingleTap,
  doubleTapEnabled = true,
  disabled = false,
  className = "",
  debounceMs = 250,
}: DoubleTapContainerProps) {
  const [showHeart, setShowHeart] = useState(false);
  const clickCountRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handlePress = (e: React.MouseEvent | React.KeyboardEvent) => {
    // A modified press belongs to the browser: it opens the link around this in a new tab.
    if (disabled || !isOwnPress(e) || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    if (!doubleTapEnabled) {
      onSingleTap?.();

      return;
    }

    clickCountRef.current += 1;

    if (clickCountRef.current === 1) {
      // First click - wait to see if there's a second
      timeoutRef.current = setTimeout(() => {
        if (clickCountRef.current === 1) {
          // Single click confirmed
          onSingleTap?.();
        }
        clickCountRef.current = 0;
      }, debounceMs);
    } else if (clickCountRef.current === 2) {
      // Double click detected
      e.preventDefault();
      e.stopPropagation();

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      // Show heart animation
      setShowHeart(true);
      onDoubleTap();

      // Hide heart after animation
      setTimeout(() => setShowHeart(false), 900);

      clickCountRef.current = 0;
    }
  };

  return (
    <div
      className={`relative select-none ${className}`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      onClick={handlePress}
      onKeyDown={(e) => {
        if (isOwnPress(e) && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          handlePress(e);
        }
      }}
    >
      {children}

      {/* Heart overlay animation */}
      <AnimatePresence>
        {showHeart && (
          <motion.div
            animate={{ opacity: 1 }}
            className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              animate={{ scale: [0, 1.3, 1] }}
              exit={{ scale: 0, opacity: 0 }}
              initial={{ scale: 0 }}
              transition={{
                duration: 0.5,
                times: [0, 0.4, 1],
                ease: [0.175, 0.885, 0.32, 1.275],
              }}
            >
              <HeartIcon className="h-24 w-24 text-red-500 drop-shadow-[0_4px_12px_rgba(239,68,68,0.5)]" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

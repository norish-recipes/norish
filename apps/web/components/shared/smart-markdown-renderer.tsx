"use client";

import Link from "next/link";
import { TimerChip } from "@/components/timer-chip";
import ReactMarkdown from "react-markdown";

import type { TimerKeywords, TimerMatch } from "@norish/shared/lib/timer-parser";
import { useRecipeLinksOpen } from "@norish/shared-react/recipes";
import { recipeTimerId } from "@norish/shared-react/recipes/timers";
import { createClientLogger } from "@norish/shared/lib/logger";
import {
  markTimers,
  parseTimerDurations,
  TIMER_HREF_PREFIX,
} from "@norish/shared/lib/timer-parser";

const logger = createClientLogger("smart-markdown-renderer");

type SmartMarkdownLinkMode = "private" | "public" | "disabled";

export type SmartMarkdownTimerConfig = {
  enabled: boolean;
  recipeId: string;
  recipeName?: string;
  stepIndex: number;
  keywords?: TimerKeywords;
};

interface SmartMarkdownRendererProps {
  text: string;
  className?: string;
  disableLinks?: boolean;
  linkMode?: SmartMarkdownLinkMode;
  timerConfig?: SmartMarkdownTimerConfig;
  timerDisplay?: "interactive" | "static";
}

/**
 * Renders text with smart markdown processing:
 * - #heading renders as styled heading
 * - /recipe-name renders as clickable link to recipe
 * - timer durations render as timer chips when timerConfig is enabled
 *
 * There is deliberately no `@`-token pass: Step Ingredients replaced inline
 * linkification outright, so legacy `@` tokens in stored text render as the
 * literal text they always were.
 */
export default function SmartMarkdownRenderer({
  text,
  className = "",
  disableLinks = false,
  linkMode,
  timerConfig,
  timerDisplay = "interactive",
}: SmartMarkdownRendererProps) {
  const resolvedLinkMode: SmartMarkdownLinkMode = disableLinks
    ? "disabled"
    : (linkMode ?? "private");
  // A recipe link the reader may not open reads as its name.
  const linksOpen = useRecipeLinksOpen();
  const recipeLinks = resolvedLinkMode === "private" && linksOpen;
  const timerMatches = parseTimerMatches(text, timerConfig);
  const timerByHrefKey = new Map(
    timerMatches.map((match, index) => [
      String(index),
      {
        durationMs: match.durationSeconds * 1000,
        id: recipeTimerId(timerConfig?.recipeId ?? "recipe", timerConfig?.stepIndex ?? 0, index),
        label: `Step ${(timerConfig?.stepIndex ?? 0) + 1} Timer`,
        originalText: match.originalText,
      },
    ])
  );
  const processedText = preprocessText(markTimers(text, timerMatches), recipeLinks);

  return (
    <span className={className}>
      <ReactMarkdown
        components={{
          // Style headings distinctly (matching card headers)
          h1: ({ children }) => (
            <span className="text-foreground mt-2 mb-1 block text-lg font-semibold">
              {children}
            </span>
          ),
          h2: ({ children }) => (
            <span className="text-foreground mt-2 mb-1 block text-lg font-semibold">
              {children}
            </span>
          ),
          a: ({ href, children }) => {
            if (href?.startsWith(TIMER_HREF_PREFIX)) {
              const timer = timerByHrefKey.get(href.slice(TIMER_HREF_PREFIX.length));

              if (timer && timerDisplay === "static") {
                return <strong data-timer-duration>{timer.originalText}</strong>;
              }

              if (!timer || resolvedLinkMode === "disabled" || !timerConfig) {
                return (
                  <span className="text-foreground decoration-muted underline underline-offset-2">
                    {children}
                  </span>
                );
              }

              return (
                <TimerChip
                  durationMs={timer.durationMs}
                  id={timer.id}
                  initialLabel={timer.label}
                  originalText={timer.originalText}
                  recipeId={timerConfig.recipeId}
                  recipeName={timerConfig.recipeName}
                />
              );
            }

            if (href?.startsWith("/recipes/")) {
              if (resolvedLinkMode !== "private") {
                return (
                  <span className="text-foreground decoration-muted font-medium underline underline-offset-2">
                    {children}
                  </span>
                );
              }

              return (
                <Link
                  className="text-foreground decoration-muted hover:decoration-foreground font-medium underline underline-offset-2 transition-colors"
                  href={href}
                  onClick={(e) => e.stopPropagation()}
                >
                  {children}
                </Link>
              );
            }

            if (resolvedLinkMode === "disabled" || !href) {
              return (
                <span className="text-foreground decoration-muted underline underline-offset-2">
                  {children}
                </span>
              );
            }

            return (
              <a
                className="text-foreground decoration-muted hover:decoration-foreground underline underline-offset-2 transition-colors"
                href={href}
                rel="noopener noreferrer"
                target="_blank"
                onClick={(e) => e.stopPropagation()}
              >
                {children}
              </a>
            );
          },

          p: ({ children }) => <span>{children}</span>,
        }}
        urlTransform={transformMarkdownUrl}
      >
        {processedText}
      </ReactMarkdown>
    </span>
  );
}

function preprocessText(text: string, recipeLinks: boolean): string {
  if (!text) return "";

  let processed = text
    .split("\n")
    .map((line) => {
      if (line.startsWith("#") && !line.startsWith("##")) {
        const content = line.slice(1).trim();

        return `## ${content}`;
      }

      return line;
    })
    .join("\n");

  if (recipeLinks) {
    processed = processed.replace(
      /\[([^[\]]+)\]\(id:([a-zA-Z0-9-]+)\)/g,
      (_, recipeName, recipeId) => {
        return `[${recipeName}](/recipes/${recipeId})`;
      }
    );
  } else {
    processed = processed.replace(
      /\[([^[\]]+)\]\(id:[a-zA-Z0-9-]+\)/g,
      (_: string, recipeName: string) => recipeName
    );
  }

  return processed;
}

function parseTimerMatches(
  text: string,
  timerConfig: SmartMarkdownTimerConfig | undefined
): TimerMatch[] {
  if (!timerConfig?.enabled) return [];

  try {
    return parseTimerDurations(text, timerConfig.keywords);
  } catch (error) {
    logger.warn({ error }, "Timer parsing failed");

    return [];
  }
}

function transformMarkdownUrl(url: string): string {
  if (url.startsWith(TIMER_HREF_PREFIX)) return url;
  if (url.startsWith("/recipes/") || url.startsWith("#")) return url;
  if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) return url;

  return "";
}

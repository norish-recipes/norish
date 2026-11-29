"use client";

import { useEffect, useRef, useState } from "react";
import NextImage from "next/image";
import { PlayIcon } from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import { hasDocumentFullscreenApi } from "@norish/shared/lib/video-fullscreen";
import {
  isYouTubePlaceholderStill,
  youtubeEmbedUrl,
  youtubeThumbnailUrls,
} from "@norish/shared/lib/youtube";

interface YouTubeEmbedProps {
  videoId: string;
  className?: string;
  /** False while another slide is showing: the player is dropped, which stops it. */
  isActive?: boolean;
  /**
   * Hands the page a way into the player's fullscreen once it is playing, or
   * `null`. The mobile hero covers the bottom of the slide with its fade and
   * title, where YouTube draws its own controls (#563), so the page offers
   * fullscreen from its chrome as it does for an uploaded video.
   */
  onFullscreenAvailabilityChange?: (enterFullscreen: (() => void) | null) => void;
}

/**
 * A recipe's YouTube video (ADR-0046). It never plays by itself: until the
 * reader presses play the slide is YouTube's still and no player loads, so
 * nothing reaches YouTube for a recipe nobody watches. The press then starts
 * the privacy-enhanced player, whose own controls take over.
 */
export default function YouTubeEmbed({
  videoId,
  className = "",
  isActive = true,
  onFullscreenAvailabilityChange,
}: YouTubeEmbedProps) {
  const t = useTranslations("recipes.carousel.youtube");
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [started, setStarted] = useState(false);
  const [wasActive, setWasActive] = useState(isActive);
  // The widescreen still first; the 4:3 one, letterboxed, where the video has none.
  const [stillMissing, setStillMissing] = useState(false);
  const stills = youtubeThumbnailUrls(videoId);

  // Swiping away drops the player, and coming back shows the still again.
  if (wasActive !== isActive) {
    setWasActive(isActive);
    if (!isActive) setStarted(false);
  }

  const playing = started && isActive;

  useEffect(() => {
    if (!onFullscreenAvailabilityChange) return;

    onFullscreenAvailabilityChange(
      playing && hasDocumentFullscreenApi(document)
        ? () => void iframeRef.current?.requestFullscreen?.()
        : null
    );
  }, [onFullscreenAvailabilityChange, playing]);

  if (playing) {
    return (
      <iframe
        ref={iframeRef}
        allowFullScreen
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        className={`h-full w-full border-0 ${className}`}
        referrerPolicy="strict-origin-when-cross-origin"
        src={youtubeEmbedUrl(videoId)}
        title={t("title")}
      />
    );
  }

  return (
    <button
      aria-label={t("play")}
      className={`group relative block h-full w-full cursor-pointer ${className}`}
      data-testid="youtube-poster"
      type="button"
      onClick={() => setStarted(true)}
    >
      {/* YouTube serves the still itself; it is never proxied through the app. */}
      <NextImage
        fill
        unoptimized
        alt=""
        className="object-cover transition-transform duration-500 group-hover:scale-105"
        sizes="(min-width: 1024px) 60vw, (min-width: 768px) 50vw, 100vw"
        src={stillMissing ? stills.fallback : stills.large}
        onError={() => setStillMissing(true)}
        onLoad={(event) => {
          if (isYouTubePlaceholderStill(event.currentTarget.naturalWidth)) setStillMissing(true);
        }}
      />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="rounded-full bg-neutral-900 p-4 transition-transform group-hover:scale-110">
          <PlayIcon className="h-8 w-8 text-white" />
        </span>
      </span>
    </button>
  );
}

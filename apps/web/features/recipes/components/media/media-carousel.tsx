"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import NextImage from "next/image";
import DoubleTapContainer from "@/components/shared/double-tap-container";
import { FallbackPlaceholder, useImageErrors } from "@/components/shared/fallback-image";
import { Carousel, useCarousel } from "@/features/recipes/components/carousel";
import { useTranslations } from "next-intl";

import { addBasePath } from "@norish/shared/lib/base-path";
import { cssMediaControlBare } from "@norish/web/config/css-tokens";

import ImageLightbox from "./image-lightbox";
import VideoPlayer from "./video-player";

export interface MediaItem {
  type: "image" | "video";
  src: string;
  thumbnail?: string | null;
  duration?: number | null;
  order: number;
  id?: string;
}

/** Recipe media data shape for buildMediaItems */
interface RecipeMedia {
  videos?: Array<{
    id?: string;
    video: string;
    thumbnail?: string | null;
    duration?: number | null;
    order: number;
  }>;
  images?: Array<{
    id?: string;
    image: string;
    order?: number;
  }>;
}

/**
 * Builds MediaItem array from recipe videos/images for use with MediaCarousel.
 * Items are sorted by their order field to maintain user-defined positioning.
 */
export function buildMediaItems(recipe: RecipeMedia): MediaItem[] {
  const items: MediaItem[] = [];

  // Add videos with their order
  if (recipe.videos) {
    for (const vid of recipe.videos) {
      items.push({
        type: "video" as const,
        src: vid.video,
        thumbnail: vid.thumbnail,
        duration: vid.duration,
        order: vid.order,
        id: vid.id,
      });
    }
  }

  // Add images with their order
  if (recipe.images) {
    for (const img of recipe.images) {
      items.push({
        type: "image" as const,
        src: img.image,
        order: img.order ?? 0,
        id: img.id,
      });
    }
  }

  return items;
}
interface MediaCarouselProps {
  items: MediaItem[];
  /** Makes each picture and video answer a double tap, which then waits before opening on one. */
  onDoubleTap?: () => void;
  onImageClick?: (index: number) => void;
  onActiveItemChange?: (item: MediaItem, index: number) => void;
  onActiveVideoControlsVisibilityChange?: (visible: boolean) => void;
  /**
   * The way into the visible video's fullscreen, or `null` whenever the
   * visible item is not a video the browser can expand. The surrounding page
   * draws the control, because the player's own sits in the band a recipe
   * hero covers with its fade and title (#563).
   */
  onActiveVideoFullscreenChange?: (enterFullscreen: (() => void) | null) => void;
  className?: string;
  aspectRatio?: "video" | "square" | "4/3";
  rounded?: boolean;
}

/** A picture that opens on a tap. */
function Picture({
  src,
  alt,
  onOpen,
  onDoubleTap,
  onError,
}: {
  src: string;
  alt: string;
  onOpen: () => void;
  onDoubleTap?: () => void;
  onError: () => void;
}) {
  return (
    <DoubleTapContainer
      className="group h-full w-full cursor-pointer"
      doubleTapEnabled={onDoubleTap !== undefined}
      onDoubleTap={() => onDoubleTap?.()}
      onSingleTap={onOpen}
    >
      <NextImage
        fill
        alt={alt}
        className="object-cover transition-transform duration-500 group-hover:scale-105"
        sizes="(min-width: 1024px) 60vw, (min-width: 768px) 50vw, 100vw"
        src={addBasePath(src)}
        onError={onError}
      />
    </DoubleTapContainer>
  );
}

/** What stands where a picture can't: nothing to open, but still a place to double tap. */
function NoPicture({ onDoubleTap, children }: { onDoubleTap?: () => void; children: ReactNode }) {
  if (!onDoubleTap) return children;

  return (
    <DoubleTapContainer
      className="flex h-full w-full items-center justify-center"
      onDoubleTap={onDoubleTap}
    >
      {children}
    </DoubleTapContainer>
  );
}

type MediaCarouselSlidesProps = {
  handleImageError: (src: string) => void;
  hasError: (src: string) => boolean;
  mediaBoxClassName: string;
  onDoubleTap?: () => void;
  onActiveItemChange?: (item: MediaItem, index: number) => void;
  onActiveVideoControlsVisibilityChange?: (visible: boolean) => void;
  onActiveVideoFullscreenChange?: (enterFullscreen: (() => void) | null) => void;
  onImageClick: (item: MediaItem, itemIndex: number) => void;
  sortedItems: MediaItem[];
};

function MediaCarouselSlides({
  handleImageError,
  hasError,
  mediaBoxClassName,
  onDoubleTap,
  onActiveItemChange,
  onActiveVideoControlsVisibilityChange,
  onActiveVideoFullscreenChange,
  onImageClick,
  sortedItems,
}: MediaCarouselSlidesProps) {
  const { selectedIndex } = useCarousel();
  const safeIndex = Math.min(selectedIndex, sortedItems.length - 1);

  useEffect(() => {
    const activeItem = sortedItems[safeIndex];

    if (!activeItem) return;

    onActiveItemChange?.(activeItem, safeIndex);

    if (activeItem.type !== "video") {
      onActiveVideoControlsVisibilityChange?.(false);
      onActiveVideoFullscreenChange?.(null);
    }
  }, [
    onActiveItemChange,
    onActiveVideoControlsVisibilityChange,
    onActiveVideoFullscreenChange,
    safeIndex,
    sortedItems,
  ]);

  return (
    <Carousel.Content className="h-full">
      {sortedItems.map((item, index) => (
        <Carousel.Item
          // Public pages carry no ids, and the same picture can sit here twice
          // (uploads are named by content hash), so only its place tells the two
          // apart; the list keeps its stored order.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          key={`${item.id ?? item.src}-${index}`}
          className="h-full"
        >
          <div className={mediaBoxClassName}>
            {item.type === "video" ? (
              <VideoPlayer
                className="h-full w-full"
                duration={item.duration}
                poster={item.thumbnail ? addBasePath(item.thumbnail) : undefined}
                src={addBasePath(item.src)}
                onDoubleTap={onDoubleTap}
                onControlsVisibilityChange={
                  index === safeIndex ? onActiveVideoControlsVisibilityChange : undefined
                }
                onFullscreenAvailabilityChange={
                  index === safeIndex ? onActiveVideoFullscreenChange : undefined
                }
              />
            ) : hasError(item.src) ? (
              <NoPicture onDoubleTap={onDoubleTap}>
                <FallbackPlaceholder />
              </NoPicture>
            ) : (
              <Picture
                alt={`Recipe media ${index + 1}`}
                src={item.src}
                onDoubleTap={onDoubleTap}
                onError={() => handleImageError(item.src)}
                onOpen={() => onImageClick(item, index)}
              />
            )}
          </div>
        </Carousel.Item>
      ))}
    </Carousel.Content>
  );
}

export default function MediaCarousel({
  items,
  onDoubleTap,
  onImageClick,
  onActiveItemChange,
  onActiveVideoControlsVisibilityChange,
  onActiveVideoFullscreenChange,
  className = "",
  aspectRatio = "video",
  rounded = true,
}: MediaCarouselProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const { handleImageError, hasError } = useImageErrors();

  const t = useTranslations("recipes.carousel");

  // Sort items: order ascending, then videos before images
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      if (a.type !== b.type) return a.type === "video" ? -1 : 1;

      return 0;
    });
  }, [items]);

  // Extract images for lightbox
  const lightboxImages = useMemo(() => {
    return sortedItems
      .filter((item) => item.type === "image")
      .map((item) => ({
        src: item.src,
        alt: `Recipe media ${item.id || ""}`,
      }));
  }, [sortedItems]);

  useEffect(() => {
    if (sortedItems.length !== 1) return;

    const activeItem = sortedItems[0];

    if (!activeItem) return;

    onActiveItemChange?.(activeItem, 0);

    if (activeItem.type !== "video") {
      onActiveVideoControlsVisibilityChange?.(false);
      onActiveVideoFullscreenChange?.(null);
    }
  }, [
    onActiveItemChange,
    onActiveVideoControlsVisibilityChange,
    onActiveVideoFullscreenChange,
    sortedItems,
  ]);

  const openLightboxForItem = useCallback(
    (item: MediaItem, itemIndex: number) => {
      if (item.type !== "image") return;

      const imgIndex = lightboxImages.findIndex((img) => img.src === item.src);

      if (imgIndex !== -1) {
        setLightboxIndex(imgIndex);
        setLightboxOpen(true);
      }
      onImageClick?.(itemIndex);
    },
    [lightboxImages, onImageClick]
  );

  const aspectRatioClass = {
    video: "aspect-video",
    square: "aspect-square",
    "4/3": "aspect-[4/3]",
  }[aspectRatio];
  const roundedClass = rounded ? "rounded-2xl" : "";
  const mediaBoxClassName = `bg-surface-tertiary relative w-full overflow-hidden ${roundedClass} ${aspectRatioClass} ${className}`;
  const carouselClassName = [
    "relative w-full [--carousel-gap:0px]",
    "[&_[data-slot=carousel-viewport-wrapper]]:h-full [&_[data-slot=carousel-viewport]]:h-full",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  // Case 0: No items
  if (!sortedItems || sortedItems.length === 0) {
    return (
      <div
        className={`bg-surface-tertiary relative w-full overflow-hidden ${roundedClass} ${aspectRatioClass} ${className} flex items-center justify-center`}
      >
        <NoPicture onDoubleTap={onDoubleTap}>
          <span className="text-muted font-medium">{t("noMediaAvailable")}</span>
        </NoPicture>
      </div>
    );
  }

  // Case 1: Single item (no carousel controls)
  if (sortedItems.length === 1) {
    const item = sortedItems[0];

    if (!item) return null;

    return (
      <>
        <div
          className={`relative w-full overflow-hidden ${roundedClass} ${aspectRatioClass} ${className}`}
        >
          {item.type === "video" ? (
            <VideoPlayer
              className="h-full w-full"
              duration={item.duration}
              poster={item.thumbnail ? addBasePath(item.thumbnail) : undefined}
              src={addBasePath(item.src)}
              onDoubleTap={onDoubleTap}
              onControlsVisibilityChange={onActiveVideoControlsVisibilityChange}
              onFullscreenAvailabilityChange={onActiveVideoFullscreenChange}
            />
          ) : hasError(item.src) ? (
            <NoPicture onDoubleTap={onDoubleTap}>
              <FallbackPlaceholder />
            </NoPicture>
          ) : (
            <Picture
              alt={t("recipeImage")}
              src={item.src}
              onDoubleTap={onDoubleTap}
              onError={() => handleImageError(item.src)}
              onOpen={() => openLightboxForItem(item, 0)}
            />
          )}
        </div>
        <ImageLightbox
          images={lightboxImages}
          initialIndex={lightboxIndex}
          isOpen={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
        />
      </>
    );
  }

  // Case 2+: Carousel
  return (
    <>
      <Carousel className={carouselClassName} opts={{ loop: true }}>
        <MediaCarouselSlides
          handleImageError={handleImageError}
          hasError={hasError}
          mediaBoxClassName={mediaBoxClassName}
          sortedItems={sortedItems}
          onDoubleTap={onDoubleTap}
          onActiveItemChange={onActiveItemChange}
          onActiveVideoControlsVisibilityChange={onActiveVideoControlsVisibilityChange}
          onActiveVideoFullscreenChange={onActiveVideoFullscreenChange}
          onImageClick={openLightboxForItem}
        />
        {/* Arrows only. The dots pill counted the media at the exact height the
            recipe title occupies below the photo, so it read as a badge on the
            title rather than a control on the picture — and a hero carousel
            does not need to state how many pictures it holds. */}
        <Carousel.Previous className={cssMediaControlBare} />
        <Carousel.Next className={cssMediaControlBare} />
      </Carousel>

      <ImageLightbox
        images={lightboxImages}
        initialIndex={lightboxIndex}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />
    </>
  );
}

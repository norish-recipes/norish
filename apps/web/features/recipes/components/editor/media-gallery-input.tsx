"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import type { SetStateAction } from "react";
import React, { useCallback, useId, useRef, useState } from "react";
import NextImage from "next/image";
import { useRecipeImages } from "@/features/recipes/hooks/use-recipe-images";
import { useRecipeVideos } from "@/features/recipes/hooks/use-recipe-videos";
import { useClipboardImagePaste } from "@/hooks/use-clipboard-image-paste";
import { usePending } from "@/hooks/use-pending";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Bars2Icon,
  PhotoIcon,
  PlayIcon,
  StarIcon,
  VideoCameraIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { useTranslations } from "next-intl";

import type { RecipeGalleryMedia } from "@norish/shared-react/recipes";
import { toastFailure, usePlatform } from "@norish/shared-react/platform";
import { ALLOWED_IMAGE_MIME_SET, isAcceptedImageMimeOrExt } from "@norish/shared/contracts";
import { MAX_RECIPE_IMAGES } from "@norish/shared/contracts/zod/recipe-images";
import { MAX_RECIPE_VIDEOS } from "@norish/shared/contracts/zod/recipe-videos";
import { addBasePath } from "@norish/shared/lib/base-path";
import { createClientLogger } from "@norish/shared/lib/logger";

const log = createClientLogger("MediaGalleryInput");

export type { RecipeGalleryMedia } from "@norish/shared-react/recipes";

interface MediaGalleryInputProps {
  media: RecipeGalleryMedia[];
  onChange: (media: SetStateAction<RecipeGalleryMedia[]>) => void;
  recipeId: string;
  maxImages?: number;
  maxVideos?: number;
}

interface SortableMediaItemProps {
  item: RecipeGalleryMedia;
  index: number;
  onDelete: (
    id: string | undefined,
    src: string,
    type: "image" | "video",
    version?: number
  ) => void;
  isFirstImage: boolean;
}

/**
 * Format duration in seconds to mm:ss
 */
function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);

  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function SortableMediaItem({ item, index, onDelete, isFirstImage }: SortableMediaItemProps) {
  const itemId = item.id || item.src;

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: itemId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : 1,
  };

  const isVideo = item.type === "video";
  const durationStr = formatDuration(item.duration);

  return (
    <div
      ref={setNodeRef}
      className="bg-surface-secondary relative aspect-square w-28 shrink-0 overflow-hidden rounded-xl shadow-sm sm:w-32"
      style={style}
    >
      {/* Drag handle */}
      <button
        ref={setActivatorNodeRef}
        className="absolute top-2 left-2 z-20 flex h-6 w-6 cursor-grab touch-none items-center justify-center rounded-full bg-neutral-900 text-white active:cursor-grabbing"
        type="button"
        {...attributes}
        {...listeners}
      >
        <Bars2Icon className="h-3.5 w-3.5" />
      </button>

      {/* Primary badge (only for first image) */}
      {isFirstImage && item.type === "image" && (
        <div className="bg-warning absolute top-2 left-10 z-10 flex h-6 w-6 items-center justify-center rounded-full text-white shadow">
          <StarIcon className="h-3.5 w-3.5" />
        </div>
      )}

      {/* Delete button */}
      <button
        className="bg-danger absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full text-white shadow"
        type="button"
        onClick={() => onDelete(item.id, item.src, item.type, item.version)}
      >
        <XMarkIcon className="h-3.5 w-3.5" />
      </button>

      {/* Media content */}
      {isVideo ? (
        <>
          {/* Video thumbnail or placeholder */}
          {item.thumbnail ? (
            <NextImage
              fill
              alt={`Video ${index + 1}`}
              className="object-cover"
              src={addBasePath(item.thumbnail)}
            />
          ) : (
            <div className="bg-surface-tertiary flex h-full w-full items-center justify-center">
              <VideoCameraIcon className="text-muted h-12 w-12" />
            </div>
          )}
          {/* Play icon overlay */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900">
              <PlayIcon className="h-5 w-5 text-white" />
            </div>
          </div>
          {/* Duration badge */}
          {durationStr && (
            <div className="absolute bottom-2 left-2 z-10 rounded bg-neutral-900 px-1.5 py-0.5 text-xs text-white">
              {durationStr}
            </div>
          )}
        </>
      ) : (
        <NextImage
          fill
          alt={`Image ${index + 1}`}
          className="object-cover"
          src={addBasePath(item.src)}
        />
      )}

      {/* Order badge */}
      <div className="absolute right-2 bottom-2 z-10 rounded bg-neutral-900 px-1.5 py-0.5 text-xs text-white">
        {index + 1}
      </div>
    </div>
  );
}

export default function MediaGalleryInput({
  media,
  onChange,
  recipeId,
  maxImages = MAX_RECIPE_IMAGES,
  maxVideos = MAX_RECIPE_VIDEOS,
}: MediaGalleryInputProps) {
  const t = useTranslations("recipes.gallery");
  const tActions = useTranslations("common.actions");
  const { uploadGalleryImage, deleteGalleryImage } = useRecipeImages();
  const { uploadGalleryVideo, deleteGalleryVideo } = useRecipeVideos();
  const { toast } = usePlatform();

  const [dragActive, setDragActive] = useState(false);
  const [isUploading, whileUploading] = usePending();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Count images and videos
  const imageCount = media.filter((m) => m.type === "image").length;
  const videoCount = media.filter((m) => m.type === "video").length;

  // Find index of first image for primary badge
  const firstImageIndex = media.findIndex((m) => m.type === "image");

  const dndId = useId();
  // Configure sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Get unique IDs for SortableContext
  const itemIds = media.map((m) => m.id || m.src);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = itemIds.indexOf(active.id as string);
      const newIndex = itemIds.indexOf(over.id as string);

      const newOrder = arrayMove(media, oldIndex, newIndex);
      const reordered = newOrder.map((item, idx) => ({ ...item, order: idx }));

      onChange(reordered);
    }
  };

  /**
   * Get video duration using HTML video element
   */
  const getVideoDuration = (file: File): Promise<number | undefined> => {
    return new Promise((resolve) => {
      const video = document.createElement("video");

      video.preload = "metadata";

      video.onloadedmetadata = () => {
        URL.revokeObjectURL(video.src);
        resolve(video.duration);
      };

      video.onerror = () => {
        URL.revokeObjectURL(video.src);
        resolve(undefined);
      };

      video.src = URL.createObjectURL(file);
    });
  };

  const handleUpload = useCallback(
    async (file: File) => {
      const isVideo = file.type.startsWith("video/");
      const isImage =
        file.type.startsWith("image/") || isAcceptedImageMimeOrExt(file, ALLOWED_IMAGE_MIME_SET);

      if (!isVideo && !isImage) {
        setUploadError("Invalid file type");
        setTimeout(() => setUploadError(null), 3000);

        return;
      }

      // Check limits
      if (isImage && imageCount >= maxImages) {
        setUploadError(`Maximum ${maxImages} images allowed`);
        setTimeout(() => setUploadError(null), 3000);

        return;
      }

      if (isVideo && videoCount >= maxVideos) {
        setUploadError(`Maximum ${maxVideos} videos allowed`);
        setTimeout(() => setUploadError(null), 3000);

        return;
      }

      setUploadError(null);

      const nextOrder = media.length;
      const upload = async () => {
        if (isVideo) {
          // Get duration from video file
          const duration = await getVideoDuration(file);

          const result = await uploadGalleryVideo(file, recipeId, nextOrder, duration);

          if (result.success && result.url) {
            const newMedia: RecipeGalleryMedia = {
              id: result.id,
              type: "video",
              src: result.url,
              thumbnail: result.thumbnail,
              duration: result.duration,
              order: result.order ?? nextOrder,
              version: result.version,
            };

            onChange((current) => [...current, newMedia]);
          } else if (result.error) {
            setUploadError(result.error);
            setTimeout(() => setUploadError(null), 3000);
          }
        } else {
          const result = await uploadGalleryImage(file, recipeId, nextOrder);

          if (result.success && result.url) {
            const newMedia: RecipeGalleryMedia = {
              id: result.id,
              type: "image",
              src: result.url,
              order: result.order ?? nextOrder,
              version: result.version,
            };

            onChange((current) => [...current, newMedia]);
          } else if (result.error) {
            setUploadError(result.error);
            setTimeout(() => setUploadError(null), 3000);
          }
        }
      };

      await whileUploading(() =>
        upload().catch((err: unknown) => {
          log.error({ err }, "Failed to upload media");
          toastFailure(toast, err, () => {
            setUploadError(t("uploadFailed"));
            setTimeout(() => setUploadError(null), 3000);
          });
        })
      );
    },
    [
      media,
      imageCount,
      videoCount,
      maxImages,
      maxVideos,
      uploadGalleryImage,
      uploadGalleryVideo,
      recipeId,
      onChange,
      t,
      toast,
      whileUploading,
    ]
  );

  const handleDelete = useCallback(
    async (id: string | undefined, src: string, type: "image" | "video", version?: number) => {
      const newMedia = media.filter((m) => m.src !== src);
      const reordered = newMedia.map((m, idx) => ({ ...m, order: idx }));

      onChange(reordered);

      if (!id) return;
      const remove = type === "video" ? deleteGalleryVideo : deleteGalleryImage;

      await remove(id, version ?? 1).catch((err: unknown) =>
        log.error({ err }, "Failed to delete media")
      );
    },
    [media, onChange, deleteGalleryImage, deleteGalleryVideo]
  );

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (imageCount < maxImages || videoCount < maxVideos) setDragActive(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (imageCount < maxImages || videoCount < maxVideos) setDragActive(true);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files?.[0]) {
      handleUpload(e.dataTransfer.files[0]);
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      handleUpload(e.target.files[0]);
      e.target.value = "";
    }
  };

  const { getOnPasteHandler } = useClipboardImagePaste({
    onFiles: ([file]) => {
      if (file) {
        handleUpload(file);
      }
    },
  });
  const onPaste = getOnPasteHandler();

  const canAddMore = imageCount < maxImages || videoCount < maxVideos;

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* Scrollable container */}
      <div
        className="scrollbar-hide w-full min-w-0 overflow-x-auto pb-2"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        <DndContext
          collisionDetection={closestCenter}
          id={dndId}
          sensors={sensors}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={itemIds} strategy={horizontalListSortingStrategy}>
            <div className="flex w-max gap-3">
              {media.map((item, index) => (
                <SortableMediaItem
                  key={item.id || item.src}
                  index={index}
                  isFirstImage={index === firstImageIndex}
                  item={item}
                  onDelete={handleDelete}
                />
              ))}

              {/* Add button */}
              {canAddMore && (
                <button
                  className={[
                    "relative flex aspect-square w-28 shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed sm:w-32",
                    dragActive
                      ? "border-accent bg-accent-soft dark:bg-accent/20"
                      : "border-border-secondary hover:border-accent",
                    isUploading ? "pointer-events-none opacity-50" : "",
                  ].join(" ")}
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragEnter={onDragEnter}
                  onDragLeave={onDragLeave}
                  onDragOver={onDragOver}
                  onDrop={onDrop}
                  onPaste={onPaste}
                >
                  {isUploading ? (
                    <div className="flex flex-col items-center gap-1">
                      <div className="border-accent h-6 w-6 animate-spin rounded-full border-2 border-t-transparent" />
                      <span className="text-accent text-xs">{t("uploading")}</span>
                    </div>
                  ) : (
                    <div className="text-muted flex flex-col items-center gap-1">
                      <PhotoIcon className="h-8 w-8" />
                      <span className="text-accent text-xs font-medium">{tActions("add")}</span>
                    </div>
                  )}

                  {uploadError && (
                    <div className="bg-danger/10 text-danger absolute inset-0 flex items-center justify-center rounded-xl p-2 text-center text-xs">
                      {uploadError}
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    accept="image/*,.heic,.heif,video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    type="file"
                    onChange={onFileChange}
                  />
                </button>
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>

      {/* Footer */}
      <div className="text-muted flex items-center justify-between text-xs">
        <span>{t("dragToReorder")}</span>
        <span>
          {imageCount}/{maxImages} images, {videoCount}/{maxVideos} videos
        </span>
      </div>
    </div>
  );
}

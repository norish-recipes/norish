"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useSubscription } from "@trpc/tanstack-react-query";

import type {
  CookbookImportPreview,
  CookbookImportProgressPayload,
} from "@norish/shared/contracts";
import { uploadForm } from "@norish/shared/lib/upload-form";

import { useTRPC } from "../trpc";

/**
 * Two-phase EPUB / PDF cookbook import hook shared across web and mobile:
 * Phase 1 uploads & previews sections; Phase 2 enqueues extraction and streams progress.
 */
export function useCookbookImport() {
  const trpc = useTRPC();
  const [preview, setPreview] = useState<CookbookImportPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [cookbookTitle, setCookbookTitle] = useState("");
  const [createCookbook, setCreateCookbook] = useState(true);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [progress, setProgress] = useState<CookbookImportProgressPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const previewMutation = useMutation(
    trpc.cookbookImport.preview.mutationOptions({
      onSuccess: (data) => {
        setErrorMessage(null);
        setPreview(data);
        setCookbookTitle(data.title);
        setCreateCookbook(true);
        setSelectedIds(new Set(data.sections.filter((s) => s.selectedByDefault).map((s) => s.id)));
        setProgress(null);
        setActiveSessionId(null);
      },
      onError: (err) => {
        setErrorMessage(err.message);
      },
    })
  );

  const startMutation = useMutation(
    trpc.cookbookImport.start.mutationOptions({
      onSuccess: (res, vars) => {
        setErrorMessage(null);
        setActiveSessionId(res.sessionId);
        setProgress({
          sessionId: res.sessionId,
          current: 0,
          total: res.total,
          imported: 0,
          skipped: 0,
          errors: [],
          cookbookTitle: vars.cookbookTitle,
          done: false,
        });
      },
      onError: (err) => {
        setErrorMessage(err.message);
      },
    })
  );

  const cancelMutation = useMutation(trpc.cookbookImport.cancelPreview.mutationOptions());

  useSubscription(
    trpc.cookbookImport.onProgress.subscriptionOptions(undefined, {
      enabled: activeSessionId !== null,
      onData: (event) => {
        if (!("payload" in event.data)) return;
        const payload = event.data.payload;

        if (payload.sessionId !== activeSessionId) return;
        setProgress(payload);
        if (payload.done) {
          setPreview(null);
        }
      },
    })
  );

  const toggleSection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  };

  return {
    preview,
    selectedIds,
    setSelectedIds,
    toggleSection,
    cookbookTitle,
    setCookbookTitle,
    createCookbook,
    setCreateCookbook,
    progress,
    errorMessage,
    isAnalyzing: previewMutation.isPending,
    isStarting: startMutation.isPending,
    uploadPreview: (file: File) => {
      setErrorMessage(null);
      previewMutation.mutate(uploadForm({ file }));
    },
    startImport: () => {
      if (!preview || selectedIds.size === 0) return;
      startMutation.mutate({
        sessionId: preview.sessionId,
        selectedSectionIds: Array.from(selectedIds),
        cookbookTitle: cookbookTitle.trim() || preview.title,
        createCookbook,
      });
    },
    cancelPreview: () => {
      if (preview) {
        cancelMutation.mutate({ sessionId: preview.sessionId });
      }
      setPreview(null);
      setSelectedIds(new Set());
      setErrorMessage(null);
    },
    resetProgress: () => {
      setProgress(null);
      setActiveSessionId(null);
      setErrorMessage(null);
    },
  };
}

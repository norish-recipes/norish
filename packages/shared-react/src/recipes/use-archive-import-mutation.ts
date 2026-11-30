"use client";

import { useMutation } from "@tanstack/react-query";

import { ARCHIVE_LIMIT_CODE } from "@norish/shared/contracts/uploads";
import { uploadForm } from "@norish/shared/lib/upload-form";

import { showRefusal, usePlatform } from "../platform";
import { useTRPC } from "../trpc";
import { useArchiveImport } from "./archive-import-store";

/** Uploads a Recipe Archive; the import then runs on the server. */
export function useArchiveImportMutation() {
  const trpc = useTRPC();
  const { toast, showError } = usePlatform();
  const started = useArchiveImport((state) => state.started);
  const context = "archive-import:start";

  const { mutate, isPending } = useMutation(
    trpc.archive.importArchive.mutationOptions({
      onSuccess: (answer) => {
        if (answer.code === ARCHIVE_LIMIT_CODE) {
          toast.show({
            severity: "danger",
            title: toast.translate("navbar.archiveImporter.toasts.tooLargeTitle"),
            description: toast.translate("navbar.archiveImporter.toasts.tooLargeDescription"),
          });

          return;
        }

        if (!answer.success || answer.total === undefined) {
          showRefusal(showError, answer, context);

          return;
        }
        started(answer.total);
        toast.show({
          severity: "default",
          title: toast.translate("navbar.archiveImporter.toasts.startTitle"),
          description: toast.translate("navbar.archiveImporter.toasts.startDescription", {
            count: answer.total,
          }),
        });
      },
      onError: (error) => showError(error, context),
    })
  );

  return {
    startImport: (file: File) => mutate(uploadForm({ file })),
    isStarting: isPending,
  };
}

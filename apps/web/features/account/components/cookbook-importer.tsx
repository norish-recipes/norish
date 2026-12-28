"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookOpenIcon, DocumentArrowUpIcon } from "@heroicons/react/24/outline";
import { Button, Checkbox, Input, Label, ProgressBar } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useCookbookImport } from "@norish/shared-react/recipes";

export default function CookbookImporter() {
  const t = useTranslations("settings.user.cookbookImport");
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const {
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
    isAnalyzing,
    isStarting,
    uploadPreview,
    startImport,
    cancelPreview,
    resetProgress,
  } = useCookbookImport();

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];

    if (f) uploadPreview(f);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];

    if (f) uploadPreview(f);
  };

  const recipeCount = useMemo(
    () => preview?.sections.filter((s) => s.kind === "recipe").length ?? 0,
    [preview]
  );

  const isRunning = Boolean(progress && !progress.done);
  const isComplete = Boolean(progress?.done);

  return (
    <div className="col-span-full space-y-4">
      {!preview && !isRunning && (
        <div
          aria-label={t("dropzoneLabel")}
          className={[
            "mt-2 flex justify-center rounded-lg border border-dashed px-6 py-10 transition-colors",
            dragActive ? "border-accent/60 bg-accent/5" : "border-border",
          ].join(" ")}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(false);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(true);
          }}
          onDrop={onDrop}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
        >
          <div className="text-center">
            <DocumentArrowUpIcon aria-hidden className="text-muted mx-auto size-10" />
            <div className="text-muted mt-4 flex items-center justify-center gap-1 text-sm">
              <label
                className="text-accent relative cursor-pointer rounded-md bg-transparent font-semibold"
                htmlFor="cookbook-file-upload"
              >
                <span>{isAnalyzing ? t("analyzing") : t("uploadFile")}</span>
                <input
                  ref={inputRef}
                  accept=".epub,.pdf"
                  className="sr-only"
                  disabled={isAnalyzing}
                  id="cookbook-file-upload"
                  type="file"
                  onChange={onInputChange}
                />
              </label>
              <p className="pl-1">{t("dragDrop")}</p>
            </div>
            <p className="text-muted mt-1 text-xs">{t("formats")}</p>
          </div>
        </div>
      )}

      {errorMessage && (
        <p className="text-danger text-sm" role="alert">
          {errorMessage}
        </p>
      )}

      {/* Phase 1: Book preview & section selection */}
      {preview && !isRunning && (
        <div className="border-border space-y-4 rounded-lg border p-4">
          <div className="flex items-start gap-4">
            {preview.coverDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt={preview.title}
                className="h-24 w-16 shrink-0 rounded object-cover shadow-xs"
                src={preview.coverDataUrl}
              />
            ) : (
              <div className="bg-default-100 flex h-24 w-16 shrink-0 items-center justify-center rounded">
                <BookOpenIcon className="text-muted size-7" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-semibold">{preview.title}</h4>
                <span className="text-muted text-xs uppercase">{preview.format}</span>
              </div>
              {preview.author && <p className="text-muted text-xs">{preview.author}</p>}
              <p className="text-muted text-xs">
                {t("detectedSummary", {
                  recipes: recipeCount,
                  total: preview.sections.length,
                })}
              </p>
              {preview.scannedPages.length > 0 && (
                <p className="text-warning text-xs">
                  {t("scannedWarning", { count: preview.scannedPages.length })}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="text-muted mb-1 block text-xs font-medium" htmlFor="cookbook-title">
                {t("cookbookTitleLabel")}
              </label>
              <Input
                id="cookbook-title"
                value={cookbookTitle}
                onChange={(e) => setCookbookTitle(e.target.value)}
              />
            </div>
            <Checkbox isSelected={createCookbook} onChange={setCreateCookbook}>
              <Checkbox.Content>
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                <Label>{t("createCookbookToggle")}</Label>
              </Checkbox.Content>
            </Checkbox>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted">
              {t("selectedCount", { selected: selectedIds.size, total: preview.sections.length })}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                onPress={() =>
                  setSelectedIds(
                    new Set(preview.sections.filter((s) => s.selectedByDefault).map((s) => s.id))
                  )
                }
              >
                {t("selectRecipesOnly")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => setSelectedIds(new Set(preview.sections.map((s) => s.id)))}
              >
                {t("selectAll")}
              </Button>
              <Button size="sm" variant="ghost" onPress={() => setSelectedIds(new Set())}>
                {t("clearSelection")}
              </Button>
            </div>
          </div>

          <div className="border-border max-h-64 divide-y overflow-x-hidden overflow-y-auto rounded-md border">
            {preview.sections.map((sec) => {
              const snippetBody = sec.snippet.startsWith(sec.title)
                ? sec.snippet.slice(sec.title.length).trim()
                : sec.snippet;

              return (
                <div
                  key={sec.id}
                  className="hover:bg-default-100/60 flex w-full items-center gap-3 px-3 py-2 text-sm"
                >
                  <Checkbox
                    aria-label={sec.title}
                    className="shrink-0"
                    isSelected={selectedIds.has(sec.id)}
                    onChange={() => toggleSection(sec.id)}
                  >
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                    </Checkbox.Content>
                  </Checkbox>
                  <button
                    className="min-w-0 flex-1 overflow-hidden text-left"
                    type="button"
                    onClick={() => toggleSection(sec.id)}
                  >
                    <div className="truncate font-medium">{sec.title}</div>
                    {snippetBody && (
                      <div className="text-muted truncate text-xs">{snippetBody}</div>
                    )}
                  </button>
                  {sec.imageCount > 0 && (
                    <span className="text-muted shrink-0 text-right text-xs whitespace-nowrap">
                      {t("photoBadge", { count: sec.imageCount })}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onPress={cancelPreview}>
              {t("cancel")}
            </Button>
            <Button isDisabled={selectedIds.size === 0 || isStarting} onPress={startImport}>
              {t("importSelected", { count: selectedIds.size })}
            </Button>
          </div>
        </div>
      )}

      {/* Phase 2: Live background import progress */}
      {progress && (
        <div className="border-border space-y-3 rounded-lg border p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">
              {isComplete
                ? t("complete", { imported: progress.imported })
                : t("importing", { current: progress.current, total: progress.total })}
            </span>
            <span className="text-muted text-xs">
              {t("progressCounts", {
                imported: progress.imported,
                errors: progress.errors.length,
              })}
            </span>
          </div>

          <ProgressBar
            aria-label={t("progressLabel")}
            maxValue={Math.max(1, progress.total)}
            value={progress.current}
          />

          {!isComplete && <p className="text-muted text-xs">{t("backgroundNotice")}</p>}

          {isComplete && progress.cookbookId && (
            <div className="flex items-center justify-between pt-1">
              <Link
                className="text-accent text-sm font-medium underline"
                href={`/cookbooks/${progress.cookbookId}`}
              >
                {t("openCookbook", { title: progress.cookbookTitle ?? "" })}
              </Link>
              <Button size="sm" variant="ghost" onPress={resetProgress}>
                {t("importAnother")}
              </Button>
            </div>
          )}

          {progress.errors.length > 0 && (
            <details className="text-xs">
              <summary className="text-warning cursor-pointer">
                {t("viewErrors", { count: progress.errors.length })}
              </summary>
              <ul className="text-muted mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-5">
                {progress.errors.map((err) => (
                  <li key={`${err.sectionId}-${err.title}`}>
                    <span className="font-medium">{err.title}:</span> {err.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

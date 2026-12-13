"use client";

import type { ReactNode } from "react";

import { ReaderTodayContext } from "@norish/shared-react/reader";

/** The reader's date as the server read it from their time zone (lib/reader-today-server.ts). */
export function ReaderTodayProvider({ value, children }: { value?: string; children: ReactNode }) {
  return <ReaderTodayContext value={value}>{children}</ReaderTodayContext>;
}

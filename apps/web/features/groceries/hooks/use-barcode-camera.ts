"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { loadBarcodeReader } from "@/features/groceries/lib/barcode-reader";

/** How often a frame is read: a pack held up is read within a blink. */
const READ_EVERY_MS = 150;

/** Whether this browser can scan: a secure context with a camera, which can come and go. */
export function useHasCamera(): boolean {
  const [hasCamera, setHasCamera] = useState(false);

  useEffect(() => {
    const devices = window.isSecureContext ? navigator.mediaDevices : undefined;

    if (!devices) return;
    let live = true;
    const check = () =>
      devices.enumerateDevices().then(
        (found) => live && setHasCamera(found.some((device) => device.kind === "videoinput")),
        () => live && setHasCamera(false)
      );

    void check();
    devices.addEventListener("devicechange", check);

    return () => {
      live = false;
      devices.removeEventListener("devicechange", check);
    };
  }, []);

  return hasCamera;
}

/** What the viewfinder shows: the camera starting, running, refused, or none to use. */
type CameraState = "starting" | "on" | "refused" | "unavailable";

/** Frames in a row the reader may fail on before the camera counts as broken. */
const FAILED_READS = 5;

const stop = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

/** A code read in a frame, with its box in the video's pixels. */
export type FoundCode = { rawValue: string; boundingBox: DOMRectReadOnly };

/** The back camera in `videoRef` while `active` and in view, each frame's codes to `onCodes`; "on"
 * once the reader loaded and the video plays. Every stream it opens is stopped, a late one too. */
export function useBarcodeCamera(
  active: boolean,
  onCodes: (codes: FoundCode[], video: HTMLVideoElement) => void
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>("starting");
  const [hidden, setHidden] = useState(false);
  const codes = useEffectEvent(onCodes);

  useEffect(() => {
    const changed = () => setHidden(document.hidden);

    document.addEventListener("visibilitychange", changed);

    return () => document.removeEventListener("visibilitychange", changed);
  }, []);

  useEffect(() => {
    const element = videoRef.current;

    if (!active || hidden || !element) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listening = new AbortController();
    const fail = (error: unknown) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      if (stream) stop(stream);
      setState(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "refused"
          : "unavailable"
      );
    };
    const ended = () => fail(null);

    setState("starting");
    const start = async () => {
      // The stream is kept the moment it opens, so a stop while the reader loads stops it too.
      const opening = navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
        .then((opened) => {
          stream = opened;
          if (stopped) stop(opened);

          return opened;
        });
      // Both settle before either is read, so neither failure goes unhandled.
      const [reader, opened] = await Promise.allSettled([loadBarcodeReader(), opening]);

      if (opened.status === "rejected") throw opened.reason;
      if (stopped) return;
      if (reader.status === "rejected") throw reader.reason;
      element.srcObject = opened.value;
      opened.value.getVideoTracks()[0]?.addEventListener("ended", ended, {
        signal: listening.signal,
      });
      await element.play();
      if (stopped) return;
      setState("on");
      let failed = 0;
      const read = async () => {
        let found: FoundCode[] = [];

        if (element.readyState >= 2) {
          try {
            found = await reader.value.detect(element);
            failed = 0;
          } catch (error) {
            failed += 1;
            if (failed >= FAILED_READS) return fail(error);
          }
        }
        if (stopped) return;
        if (found.length > 0) codes(found, element);
        timer = setTimeout(read, READ_EVERY_MS);
      };

      void read();
    };

    start().catch(fail);

    return () => {
      stopped = true;
      clearTimeout(timer);
      listening.abort();
      if (stream) stop(stream);
      element.srcObject = null;
    };
  }, [active, hidden]);

  return { videoRef, state };
}

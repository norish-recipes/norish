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
export type CameraState = "starting" | "on" | "refused" | "unavailable";

const stop = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

/**
 * The back camera in `videoRef`'s video while `active` and the page is in view, each frame's codes
 * handed to `onCodes`. Every stream it opens is stopped, one that arrives after it was stopped too.
 */
export function useBarcodeCamera(active: boolean, onCodes: (texts: string[]) => void) {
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
    const ended = () => setState("unavailable");

    setState("starting");
    const start = async () => {
      const reader = loadBarcodeReader();
      const opened = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });

      stream = opened;
      if (stopped) return stop(opened);
      const reading = await reader;

      if (stopped) return;
      element.srcObject = opened;
      opened.getVideoTracks()[0]?.addEventListener("ended", ended);
      await element.play().catch(() => undefined);
      setState("on");
      const read = async () => {
        const found = element.readyState >= 2 ? await reading.detect(element).catch(() => []) : [];

        if (stopped) return;
        if (found.length > 0) codes(found.map((code) => code.rawValue));
        timer = setTimeout(read, READ_EVERY_MS);
      };

      void read();
    };

    start().catch((error: unknown) => {
      if (stream) stop(stream);
      if (!stopped) {
        setState(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "refused"
            : "unavailable"
        );
      }
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) {
        stream.getVideoTracks()[0]?.removeEventListener("ended", ended);
        stop(stream);
      }
      element.srcObject = null;
    };
  }, [active, hidden]);

  return { videoRef, state };
}

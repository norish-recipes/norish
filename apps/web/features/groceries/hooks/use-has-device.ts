"use client";

import { useEffect, useState } from "react";

/** Whether this browser may use a camera or microphone: a secure context with one, which can come
 * and go. */
export function useHasDevice(kind: "videoinput" | "audioinput"): boolean {
  const [has, setHas] = useState(false);

  useEffect(() => {
    const devices = window.isSecureContext ? navigator.mediaDevices : undefined;

    if (!devices) return;
    let live = true;
    const check = () =>
      devices.enumerateDevices().then(
        (found) => live && setHas(found.some((device) => device.kind === kind)),
        () => live && setHas(false)
      );

    void check();
    devices.addEventListener("devicechange", check);

    return () => {
      live = false;
      devices.removeEventListener("devicechange", check);
    };
  }, [kind]);

  return has;
}

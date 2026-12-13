import { useState } from "react";

/** A disc keyed by the image address keeps its glyph until the image is ready. */
export function useCreditImage(image?: string | null) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");

  return {
    path: status === "failed" ? null : image,
    loaded: status === "loaded",
    onLoad: () => setStatus("loaded"),
    onError: () => setStatus("failed"),
  };
}

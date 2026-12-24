import type { IncomingMessage, ServerResponse } from "node:http";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { getMaxVideoFileSize } from "@norish/shared-server/config/server-config-loader";
import { serverLogger } from "@norish/shared-server/logger";
import { MAX_OCR_FILES, SPOKEN_CLIP_MAX_BYTES } from "@norish/shared/contracts/uploads";
import { addBasePath } from "@norish/shared/lib/base-path";

/** Room for multipart framing and form fields around the largest upload. */
const MARGIN = 1024 * 1024;

/** The largest body a route accepts by static config: an avatar, or a full photo import. */
function staticLimit() {
  return (
    Math.max(
      SERVER_CONFIG.MAX_AVATAR_FILE_SIZE,
      MAX_OCR_FILES * SERVER_CONFIG.MAX_IMAGE_FILE_SIZE
    ) + MARGIN
  );
}

/** Adds the admin-set video limit; a failed lookup keeps the static one. */
async function fullLimit(fallback: number) {
  try {
    return Math.max(fallback, (await getMaxVideoFileSize()) + MARGIN);
  } catch (err) {
    serverLogger.error({ err }, "Body cap could not read the video limit");

    return fallback;
  }
}

/** Destroys the request; the 413 goes out first only while headers are still unsent. */
function refuse(req: IncomingMessage, res: ServerResponse) {
  if (res.headersSent) return void req.destroy();
  res.writeHead(413, { Connection: "close", "Content-Type": "text/plain" });
  res.end("Payload too large", () => req.destroy());
}

/**
 * Answers 413 and returns false when the body passes the largest upload limit.
 * A declared length within the static limit skips the video limit lookup; any other body waits for it.
 */
export async function capRequestBody(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const { "content-length": length, "transfer-encoding": transferEncoding } = req.headers;

  if (length === undefined && transferEncoding === undefined) return true;

  // One spoken clip is far under the other uploads, so it is refused before it is buffered.
  const isClip = req.url?.split("?")[0] === addBasePath("/api/trpc/speech.hear");
  const threshold = isClip ? SPOKEN_CLIP_MAX_BYTES + MARGIN : staticLimit();

  if (transferEncoding === undefined && Number(length) <= threshold) return true;

  // Counting in push() sees every chunk, those arriving during the lookup included.
  let limit = Infinity;
  let received = 0;
  let refused = false;
  const push = req.push.bind(req);
  const refuseOnce = () => {
    if (refused) return;
    refused = true;
    refuse(req, res);
  };

  req.push = (chunk, encoding) => {
    received += chunk?.length ?? 0;
    if (received <= limit) return push(chunk, encoding);
    refuseOnce();

    return false;
  };

  limit = isClip ? threshold : await fullLimit(threshold);
  if (received > limit || Number(length) > limit) refuseOnce();

  return !refused;
}

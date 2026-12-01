import type { IncomingMessage, ServerResponse } from "node:http";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { getMaxVideoFileSize } from "@norish/shared-server/config/server-config-loader";
import { serverLogger } from "@norish/shared-server/logger";
import { MAX_OCR_FILES } from "@norish/shared/contracts/uploads";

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
 * The video limit is read only for a body past the static one.
 */
export async function capRequestBody(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const { "content-length": length, "transfer-encoding": transferEncoding } = req.headers;

  if (length === undefined && transferEncoding === undefined) return true;

  const threshold = staticLimit();

  if (transferEncoding === undefined && Number(length) <= threshold) return true;

  // Counting in push() sees every chunk without starting the stream before Next reads it.
  let limit = threshold;
  let lookup: Promise<void> | undefined;
  let received = 0;
  let refused = false;
  const push = req.push.bind(req);
  const refuseOnce = () => {
    if (refused) return;
    refused = true;
    refuse(req, res);
  };
  // Bytes arriving while the lookup is pending still count once it answers.
  const lookUp = () => {
    if (lookup) return lookup;
    limit = Infinity;
    lookup = fullLimit(threshold).then((found) => {
      limit = found;
      if (received > limit) refuseOnce();
    });

    return lookup;
  };

  req.push = (chunk, encoding) => {
    received += chunk?.length ?? 0;
    if (received > limit) void lookUp();
    if (received <= limit) return push(chunk, encoding);
    refuseOnce();

    return false;
  };

  if (Number(length) > threshold) {
    await lookUp();
    if (Number(length) > limit) refuseOnce();
  }

  return !refused;
}

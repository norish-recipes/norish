import type { IncomingMessage, ServerResponse } from "node:http";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { getMaxVideoFileSize } from "@norish/shared-server/config/server-config-loader";

/** Room for multipart framing and form fields around the largest upload. */
const MARGIN = 1024 * 1024;

/** Destroys the request; the 413 goes out first only while headers are still unsent. */
function refuse(req: IncomingMessage, res: ServerResponse) {
  if (res.headersSent) return void req.destroy();
  res.writeHead(413, { Connection: "close", "Content-Type": "text/plain" });
  res.end("Payload too large", () => req.destroy());
}

/** Answers 413 and returns false when the body passes the largest upload limit. */
export async function capRequestBody(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const { "content-length": length, "transfer-encoding": transferEncoding } = req.headers;

  if (length === undefined && transferEncoding === undefined) return true;

  // Counting in push() sees every chunk without starting the stream before Next reads it.
  // It starts before the limit lookup, so bytes arriving meanwhile still count.
  let limit: number | undefined;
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
    if (limit === undefined || received <= limit) return push(chunk, encoding);
    refuseOnce();

    return false;
  };

  limit =
    Math.max(
      SERVER_CONFIG.MAX_AVATAR_FILE_SIZE,
      SERVER_CONFIG.MAX_IMAGE_FILE_SIZE,
      await getMaxVideoFileSize()
    ) + MARGIN;

  if (Number(length) > limit || received > limit) {
    refuseOnce();

    return false;
  }

  return true;
}

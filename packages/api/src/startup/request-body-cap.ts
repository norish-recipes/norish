import type { IncomingMessage, ServerResponse } from "node:http";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { getMaxVideoFileSize } from "@norish/shared-server/config/server-config-loader";

/** Room for multipart framing and form fields around the largest upload. */
const MARGIN = 1024 * 1024;

function refuse(req: IncomingMessage, res: ServerResponse) {
  if (res.headersSent) return;
  res.writeHead(413, { Connection: "close", "Content-Type": "text/plain" });
  res.end("Payload too large", () => req.destroy());
}

/** Answers 413 and returns false when the body passes the largest upload limit. */
export async function capRequestBody(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const { "content-length": length, "transfer-encoding": chunked } = req.headers;

  if (length === undefined && chunked === undefined) return true;

  const limit =
    Math.max(
      SERVER_CONFIG.MAX_AVATAR_FILE_SIZE,
      SERVER_CONFIG.MAX_IMAGE_FILE_SIZE,
      await getMaxVideoFileSize()
    ) + MARGIN;

  if (Number(length) > limit) {
    refuse(req, res);

    return false;
  }

  // Counting in push() sees every chunk without starting the stream before Next reads it.
  let received = 0;
  const push = req.push.bind(req);

  req.push = (chunk, encoding) => {
    received += chunk?.length ?? 0;
    if (received <= limit) return push(chunk, encoding);
    refuse(req, res);

    return false;
  };

  return true;
}

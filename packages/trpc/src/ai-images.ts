import { TRPCError } from "@trpc/server";

import { isAIEnabled } from "@norish/auth/permissions";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { imageMimeType } from "@norish/shared-server/media/storage";

import type { UploadedFile } from "./form-data";

export async function assertAIEnabled(): Promise<void> {
  if (!(await isAIEnabled())) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI features are disabled" });
  }
}

/** An upload as the AI Runtime takes an image, its type read from its bytes: any image, or only
 * those `accepted`. */
export async function readImageUpload(upload: UploadedFile, accepted?: readonly string[]) {
  if (upload.size > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
    throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "A file is too large" });
  }
  const buffer = Buffer.from(await upload.arrayBuffer());
  const mimeType = imageMimeType(buffer);

  if (!mimeType) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A file is not an image" });
  }
  if (accepted && !accepted.includes(mimeType)) {
    const types = new Intl.ListFormat("en-GB").format(accepted);

    throw new TRPCError({ code: "BAD_REQUEST", message: `Only ${types} are taken` });
  }

  return { data: buffer.toString("base64"), mimeType };
}

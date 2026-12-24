import { TRPCError } from "@trpc/server";

import type { SpokenClip } from "@norish/shared-server/ingredients/spoken-phrase";
import { isAIEnabled } from "@norish/auth/permissions";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { imageMimeType } from "@norish/shared-server/media/storage";
import { SPOKEN_CLIP_MAX_BYTES } from "@norish/shared/contracts/uploads";

import type { UploadedFile } from "./form-data";

export async function assertAIEnabled(): Promise<void> {
  if (!(await isAIEnabled())) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI features are disabled" });
  }
}

/** An upload's bytes and the type they tell: refused over `maxBytes`, or where that type is none
 * of those `accepted`. */
async function readUpload<T extends string>(
  upload: UploadedFile,
  maxBytes: number,
  typeOf: (data: Buffer) => T | null | undefined,
  unknownType: string,
  accepted?: readonly string[]
) {
  if (upload.size > maxBytes) {
    throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "A file is too large" });
  }
  const data = Buffer.from(await upload.arrayBuffer());
  const type = typeOf(data);

  if (!type) {
    throw new TRPCError({ code: "BAD_REQUEST", message: unknownType });
  }
  if (accepted && !accepted.includes(type)) {
    const types = new Intl.ListFormat("en-GB").format(accepted);

    throw new TRPCError({ code: "BAD_REQUEST", message: `Only ${types} are taken` });
  }

  return { data, type };
}

/** An upload as the AI Runtime takes an image: any image, or only those `accepted`. */
export async function readImageUpload(upload: UploadedFile, accepted?: readonly string[]) {
  const { data, type } = await readUpload(
    upload,
    SERVER_CONFIG.MAX_IMAGE_FILE_SIZE,
    imageMimeType,
    "A file is not an image",
    accepted
  );

  return { data: data.toString("base64"), mimeType: type };
}

/** What browsers record, told by its first bytes: WebM, MP4 (Safari) or Ogg. */
function clipDemuxer(data: Buffer): SpokenClip["demuxer"] | null {
  if (data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "matroska";
  if (data.toString("latin1", 4, 8) === "ftyp") return "mov";

  return data.toString("latin1", 0, 4) === "OggS" ? "ogg" : null;
}

/** An upload as a spoken clip. */
export async function readClipUpload(upload: UploadedFile): Promise<SpokenClip> {
  const { data, type } = await readUpload(
    upload,
    SPOKEN_CLIP_MAX_BYTES,
    clipDemuxer,
    "Only WebM, MP4 and Ogg audio are taken"
  );

  return { data, demuxer: type };
}

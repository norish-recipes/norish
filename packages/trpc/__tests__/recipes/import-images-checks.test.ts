// @vitest-environment node
/** importFromImages refuses what the OCR pipeline can't take before any job is queued. */
import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_OCR_FILES } from "@norish/shared/contracts/uploads";

import { recipesRouter } from "../../src/routers/recipes";
import { isAIEnabled } from "../mocks/permissions";
import { createMockAuthedContext, createMockHousehold, createMockUser } from "./test-utils";

const mocked = vi.hoisted(() => ({ addImageImportJob: vi.fn() }));

vi.mock("@norish/queue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/queue")>();

  return { ...actual, addImageImportJob: mocked.addImageImportJob };
});
vi.mock("@norish/queue/registry", () => ({ getQueues: vi.fn(() => ({ imageImport: {} })) }));
vi.mock("@norish/config/env-config-server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@norish/config/env-config-server")>();

  return { ...actual, SERVER_CONFIG: { ...actual.SERVER_CONFIG, MAX_IMAGE_FILE_SIZE: 1000 } };
});
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/recipes", () => import("../mocks/realtime/recipes"));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));

const t = initTRPC.context<ReturnType<typeof createMockAuthedContext>>().create({
  transformer: superjson,
});

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function png(size = 200) {
  const bytes = new Uint8Array(size);

  bytes.set(PNG_HEAD);

  return new File([bytes], "a.png", { type: "image/png" });
}

// Each kind a picker can send, kept short: a small real image is still an image.
function head(...parts: (number[] | string)[]) {
  const bytes = parts.flatMap((part) =>
    typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part
  );

  return new Uint8Array([...bytes, ...new Array(40 - bytes.length).fill(0)]);
}

const FTYP_SIZE = [0x00, 0x00, 0x00, 0x18];
const IMAGE_KINDS: [string, string, Uint8Array, string][] = [
  ["JPEG", "image/jpeg", head([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"],
  ["PNG", "image/png", head(PNG_HEAD), "image/png"],
  ["WebP", "image/webp", head("RIFF", [0x20, 0, 0, 0], "WEBP"), "image/webp"],
  ["HEIC", "image/heic", head(FTYP_SIZE, "ftypheic"), "image/heic"],
  ["HEIF", "image/heif", head(FTYP_SIZE, "ftypmif1"), "image/heic"],
  ["HEIC (empty MIME)", "", head(FTYP_SIZE, "ftypheic"), "image/heic"],
  ["AVIF", "image/avif", head(FTYP_SIZE, "ftypavif"), "image/avif"],
  ["GIF", "image/gif", head("GIF89a"), "image/gif"],
];

function upload(files: File[]) {
  const form = new FormData();

  files.forEach((file, i) => form.append(`file${i}`, file));

  return t
    .createCallerFactory(recipesRouter)(
      createMockAuthedContext(createMockUser(), createMockHousehold())
    )
    .importFromImages(form);
}

beforeEach(() => {
  mocked.addImageImportJob.mockReset().mockResolvedValue({ status: "queued", job: { id: "j" } });
  isAIEnabled.mockResolvedValue(true);
});

describe("importFromImages checks", () => {
  it("queues valid images", async () => {
    await upload([png()]);

    expect(mocked.addImageImportJob).toHaveBeenCalledTimes(1);
  });

  it.each(IMAGE_KINDS)(
    "queues a small %s with detected MIME type",
    async (_kind, type, bytes, expectedMime) => {
      await upload([new File([bytes], "a", { type })]);

      expect(mocked.addImageImportJob).toHaveBeenCalledTimes(1);
      const jobData = mocked.addImageImportJob.mock.calls[0]?.[1];

      expect(jobData.files[0].mimeType).toBe(expectedMime);
    }
  );

  it.each([
    ["an 11th file", () => upload(Array.from({ length: MAX_OCR_FILES + 1 }, () => png()))],
    ["an oversized file", () => upload([png(1001)])],
    [
      "a non-image",
      () => upload([new File([new Uint8Array(200)], "a.png", { type: "image/png" })]),
    ],
    [
      "AI off",
      () => {
        isAIEnabled.mockResolvedValue(false);

        return upload([png()]);
      },
    ],
  ])("refuses %s", async (_name, run) => {
    await expect(run()).rejects.toThrow();
    expect(mocked.addImageImportJob).not.toHaveBeenCalled();
  });
});

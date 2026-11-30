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

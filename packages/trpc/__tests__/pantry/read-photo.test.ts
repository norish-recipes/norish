// @vitest-environment node
/** Reading a grocery photo, through the real feature; only the model is mocked. */
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import units from "@norish/config/units.default.json" with { type: "json" };
import { AIProviderError } from "@norish/shared-server/ai/runtime/errors";
import { MODEL_MAY_NOT_READ_IMAGES_REFUSAL } from "@norish/shared/contracts/zod";

import { pantryProcedures } from "../../src/routers/pantry/pantry";
import {
  createMockAuthedContext,
  createMockCallerContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { isAIEnabled } from "../mocks/permissions";

const mocks = vi.hoisted(() => ({
  generateStructured: vi.fn(),
  getUnits: vi.fn(),
  /** The names of media storage's save functions called. */
  saves: [] as string[],
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({
  generateStructured: mocks.generateStructured,
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getUnits: mocks.getUnits,
  getDefaultLocale: async () => "fr",
  isValidEnabledLocale: async (locale: string) => ["nl", "de-formal", "pt-BR"].includes(locale),
}));
vi.mock("@norish/shared-server/media/storage", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const saves = Object.keys(actual).filter((name) => name.startsWith("save"));

  return {
    ...actual,
    ...Object.fromEntries(saves.map((name) => [name, async () => void mocks.saves.push(name)])),
  };
});
vi.mock("@norish/db/repositories/pantry", () => ({}));
vi.mock("@norish/shared-server/ingredients/pantry", () => ({}));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/pantry", () => import("../mocks/realtime/pantry"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: mocks.log,
  serverLogger: mocks.log,
  createLogger: () => mocks.log,
}));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PHOTO = Buffer.from(JPEG).toString("base64");
const BOX = { left: 0.1, top: 0.2, right: 0.3, bottom: 0.4 };
const found = (name: string, amount: string | null = null, box: unknown = null) => ({
  name,
  amount,
  box,
});

const bytesOf = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

function form(bytes: Uint8Array<ArrayBuffer> = JPEG, locale = "nl", type = "image/jpeg") {
  const data = new FormData();

  data.append("photo", new File([bytes], "photo.jpg", { type }));
  data.append("locale", locale);

  return data;
}

describe("pantry.readPhoto", () => {
  const ctx = createMockAuthedContext(createMockUser(), createMockHousehold());
  const caller = pantryProcedures.createCaller(createMockCallerContext(ctx));

  beforeEach(() => {
    mocks.generateStructured.mockReset().mockResolvedValue({ items: [] });
    isAIEnabled.mockReset().mockResolvedValue(true);
    mocks.getUnits.mockReset().mockResolvedValue(units);
  });

  it("answers each thing with its amount as the field reads it, and its box", async () => {
    mocks.generateStructured.mockResolvedValue({
      items: [
        found(" melk ", "1,5 l", BOX),
        found("uien", "3"),
        found("wc-papier", "a few"),
        found("eieren", "2 x 500 ml"),
        found("  ", "1"),
      ],
    });

    await expect(caller.readPhoto(form())).resolves.toEqual([
      { name: "melk", amount: 1.5, unit: "liter", box: BOX },
      { name: "uien", amount: 3, unit: null, box: null },
      { name: "wc-papier", amount: null, unit: null, box: null },
      { name: "eieren", amount: null, unit: null, box: null },
    ]);
    expect(mocks.generateStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: "grocery-photo",
        sections: ["LANGUAGE: Dutch"],
        images: [{ data: Buffer.from(JPEG).toString("base64"), mimeType: "image/jpeg" }],
      })
    );
  });

  it.each([
    ["2", 2, null],
    ["500 ml", 500, "milliliter"],
    ["1,5 l", 1.5, "liter"],
    ["3 x 200 g", null, null],
    ["a few", null, null],
    ["3", 3, null],
    ["0.75 l", 0.75, "liter"],
    ["500ml", 500, "milliliter"],
    ["2 packs", 2, "pack"],
    // Dates, ranges and what may be either stay unread: missing is better than wrong.
    ["12/2026", null, null],
    ["12-2026", null, null],
    ["12.2026", null, null],
    ["24-12", null, null],
    ["24/12", null, null],
    ["24.12", null, null],
    ["24 12 2026", null, null],
    ["2-3", null, null],
    ["1/2", null, null],
    ["2 x", null, null],
    ["1.000 g", null, null],
    ["", null, null],
  ])(
    "reads an amount of %j only as a number, or a number and a unit",
    async (written, amount, unit) => {
      mocks.generateStructured.mockResolvedValue({ items: [found("milk", written)] });

      await expect(caller.readPhoto(form())).resolves.toEqual([
        { name: "milk", amount, unit, box: null },
      ]);
    }
  );

  it.each([
    ["nl", "Dutch"],
    ["de-formal", "German"],
    ["pt-BR", "Brazilian Portuguese"],
    // No language of this server: named in its own.
    ["en-abc", "French"],
    ["../nl", "French"],
  ])("names things in the language of %s", async (locale, language) => {
    await caller.readPhoto(form(JPEG, locale));

    expect(mocks.generateStructured.mock.calls[0]![0].sections).toEqual([`LANGUAGE: ${language}`]);
  });

  it.each([
    ["in pixels", { left: 10, top: 20, right: 30, bottom: 40 }],
    ["past the edge", { ...BOX, right: 1.2 }],
    ["before the edge", { ...BOX, left: -0.1 }],
    ["inside out", { ...BOX, right: 0.1 }],
    ["upside down", { ...BOX, bottom: 0.1 }],
    ["that is a sliver", { left: 0.2, top: 0.1, right: 0.205, bottom: 0.9 }],
    ["around the whole photo", { left: 0, top: 0, right: 1, bottom: 0.99 }],
  ])("drops a box %s and keeps its row", async (_why, box) => {
    mocks.generateStructured.mockResolvedValue({ items: [found("milk", null, box)] });

    await expect(caller.readPhoto(form())).resolves.toEqual([
      { name: "milk", amount: null, unit: null, box: null },
    ]);
  });

  it("keeps the row of a box that is not of the shape asked", async () => {
    await caller.readPhoto(form());
    const { schema } = mocks.generateStructured.mock.calls[0]![0];

    expect(schema.parse({ items: [found("milk", null, [1, 2, 3, 4])] })).toEqual({
      items: [found("milk")],
    });
  });

  it("answers nothing where nothing was found", async () => {
    await expect(caller.readPhoto(form())).resolves.toEqual([]);
  });

  it("asks no model with AI off", async () => {
    isAIEnabled.mockResolvedValue(false);

    await expect(caller.readPhoto(form())).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocks.generateStructured).not.toHaveBeenCalled();
  });

  it("tells a model that may not read images from any other failure", async () => {
    const failWith = (message: string) => {
      const cause = new Error(message);

      mocks.generateStructured.mockRejectedValue(
        new AIProviderError(message, { retryable: false, cause })
      );
    };

    failWith("Image input is not enabled for this model");
    await expect(caller.readPhoto(form())).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      cause: { refusal: MODEL_MAY_NOT_READ_IMAGES_REFUSAL },
    });

    failWith("Could not process image");
    await expect(caller.readPhoto(form())).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not process image",
    });
  });

  it.each([
    ["image/jpeg", JPEG],
    ["image/png", bytesOf("\x89PNG\r\n\x1a\n0000")],
    ["image/webp", bytesOf("RIFF0000WEBP")],
  ])("reads a photo that is %s by its bytes, whatever it is sent as", async (mimeType, bytes) => {
    await caller.readPhoto(form(bytes, "nl", "image/heic"));

    expect(mocks.generateStructured.mock.calls[0]![0].images).toEqual([
      { data: Buffer.from(bytes).toString("base64"), mimeType },
    ]);
  });

  it.each([
    ["HEIC", bytesOf("\0\0\0\x18ftypheic")],
    ["AVIF", bytesOf("\0\0\0\x18ftypavif")],
    ["GIF", bytesOf("GIF89a000000")],
  ])("refuses a %s, sent as a JPEG too", async (_kind, bytes) => {
    await expect(caller.readPhoto(form(bytes))).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Only image/jpeg, image/png and image/webp are taken",
    });
    expect(mocks.generateStructured).not.toHaveBeenCalled();
  });

  it("refuses a photo over the cap, and a file that is no image", async () => {
    const large = new Uint8Array(SERVER_CONFIG.MAX_IMAGE_FILE_SIZE + 1);
    large.set(JPEG);

    await expect(caller.readPhoto(form(large))).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
    });
    await expect(caller.readPhoto(form(new Uint8Array([1, 2, 3, 4])))).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(mocks.generateStructured).not.toHaveBeenCalled();
  });

  const failure = (message: string) => {
    // The provider's own error holds the request's body.
    const cause = Object.assign(new Error(message), { requestBodyValues: { image: PHOTO } });

    return () =>
      mocks.generateStructured.mockRejectedValue(
        new AIProviderError(message, { retryable: false, cause })
      );
  };

  it.each([
    ["a read", () => undefined, JPEG],
    ["a refused model", failure("Image input is not enabled for this model"), JPEG],
    ["a failed read", failure("Could not process image"), JPEG],
    ["a refused file", () => undefined, bytesOf("GIF89a000000")],
  ])("leaves the photo in no file and no log after %s", async (_after, arrange, bytes) => {
    const levels = Object.values(mocks.log);
    const writes = [
      ...(["writeFile", "appendFile", "copyFile", "open", "rename", "cp"] as const).map((name) =>
        vi.spyOn(fsPromises, name).mockRejectedValue(new Error("no writes"))
      ),
      ...(["writeFile", "writeFileSync", "appendFile", "appendFileSync", "copyFile"] as const).map(
        (name) => vi.spyOn(fs, name).mockReturnValue(undefined)
      ),
      vi.spyOn(fs, "createWriteStream"),
    ];

    // Named imports of the built-ins see the spies too.
    syncBuiltinESMExports();
    levels.forEach((level) => level.mockClear());
    mocks.saves.length = 0;
    arrange();
    await caller.readPhoto(form(bytes)).catch(() => null);
    const written = writes.flatMap((write) => write.mock.calls);

    writes.forEach((write) => write.mockRestore());
    syncBuiltinESMExports();

    expect(written).toEqual([]);
    expect(mocks.saves).toEqual([]);

    const logged = levels.flatMap((level) => level.mock.calls);

    expect(logged).not.toEqual([]);
    expect(inspect(logged, { depth: null })).not.toContain(Buffer.from(bytes).toString("base64"));
    expect(inspect(logged, { depth: null })).not.toMatch(/Buffer|Uint8Array|File/);
  });
});

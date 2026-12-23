// @vitest-environment node
/** The parser service's answer, through the real adapter and download, to stored steps with photos. */
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { adaptRecipeScrapersResponse } from "@norish/api/parser/python/adapter";
import { RecipeScrapersParserSuccessSchema } from "@norish/api/parser/python/contract";

const uploadsDir = vi.hoisted(() => ({ path: "" }));

vi.mock("@norish/config/env-config-server", () => ({
  SERVER_CONFIG: {
    get UPLOADS_DIR() {
      uploadsDir.path ||= mkdtempSync(path.join(os.tmpdir(), "step-photos-test-"));

      return uploadsDir.path;
    },
    YT_DLP_BIN_DIR: os.tmpdir(),
    MAX_IMAGE_FILE_SIZE: 5 * 1024 * 1024,
  },
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getMaxVideoFileSize: vi.fn(),
  getPageRenderersConfig: async () => ({ allowPrivateAddresses: true }),
  getUnits: async () => ({}),
}));
vi.mock("@norish/shared-server/logger", () => {
  const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const logger = { ...log, child: () => log };

  return { serverLogger: logger, parserLogger: logger, createLogger: () => logger };
});

const RECIPE_ID = "0c7fcd0e-4f1a-4f5f-9a5e-92b1a54d21aa";
let server: http.Server;
let origin: string;

beforeAll(async () => {
  const photo = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "#c33" },
  })
    .png()
    .toBuffer();

  server = http.createServer((_request, response) => {
    response.setHeader("content-type", "image/png");
    response.end(photo);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  rmSync(uploadsDir.path, { recursive: true, force: true });
});

describe("a parser service answer with step photos", () => {
  it("keeps the text steps as they are and stores the photo on its step", async () => {
    const lines = ["Prep", "Chop the onion.", "Salt &amp; stir.", "Serve."];
    const answer = (recipe: Record<string, unknown>) =>
      RecipeScrapersParserSuccessSchema.parse({
        ok: true,
        canonicalUrl: "https://example.com/salad",
        parser: {
          mode: "wild",
          scraper: "SchemaScraperFactory.SchemaScraper",
          host: null,
          siteName: null,
          version: "15.14.0",
        },
        recipe: {
          title: "Salad",
          ingredients: ["1 onion"],
          ingredient_groups: [{ ingredients: ["1 onion"], purpose: null }],
          instructions: lines.join("\n"),
          instructions_list: lines,
          ...recipe,
        },
        media: { images: [], videos: [] },
      });
    const adapt = (recipe: Record<string, unknown>) =>
      adaptRecipeScrapersResponse(answer(recipe), RECIPE_ID, "https://example.com/salad", []);

    const plain = await adapt({});
    const withPhotos = await adapt({
      recipeInstructions: [
        "Prep",
        {
          "@type": "HowToStep",
          text: "Chop the onion.",
          image: [{ "@type": "ImageObject", url: `${origin}/chop.png` }],
        },
        "Salt &amp; stir.",
        "Serve.",
      ],
    });

    expect(plain?.steps?.map(({ step }) => step)).toEqual([
      "Prep",
      "Chop the onion.",
      "Salt & stir.",
      "Serve.",
    ]);

    const stored = withPhotos?.steps?.[1]?.images?.[0]?.image;

    expect(withPhotos?.steps).toEqual(
      plain?.steps?.map((step, i) =>
        i === 1 ? { ...step, images: [{ image: stored, order: 0 }] } : step
      )
    );
    expect(stored).toMatch(new RegExp(`^/recipes/${RECIPE_ID}/steps/.+\\.jpg$`));
    expect(existsSync(path.join(uploadsDir.path, stored!))).toBe(true);
  });
});

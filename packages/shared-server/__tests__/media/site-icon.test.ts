// @vitest-environment node
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {
  afterAll,
  afterEach,
  assert,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { claimSiteIcon, getSiteIconAddress } from "@norish/db/repositories/site-icons";
import { iconFileName } from "@norish/shared-server/media/ingredient-icon";
import {
  declaredIcon,
  downloadSiteIcon,
  fetchMissingSiteIcon,
  makeSiteIcon,
} from "@norish/shared-server/media/site-icon";

const config = vi.hoisted(() => ({ allowPrivateAddresses: true }));

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getPageRenderersConfig: async () => config,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const home = "https://food.test/en/";
const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="13" fill="red"/></svg>'
);

describe("a site's declared icon", () => {
  it("uses the largest declared size, resolving relative to the final page or base", () => {
    const links = `
      <link rel="icon" sizes="32x32" href="/tiny.png">
      <link rel="SHORTCUT ICON" sizes="16x16 256x256" href="big.png">
      <link rel="apple-touch-icon" sizes="180x180" href="/apple.png">
      <link rel="mask-icon" sizes="512x512" href="/mask.svg">`;

    expect(declaredIcon(links, home)).toBe(home + "big.png");
    expect(declaredIcon('<base href="../assets/">' + links, home)).toBe(
      "https://food.test/assets/big.png"
    );
  });

  it("accepts touch icons and scalable icons and skips unusable links", () => {
    const apple = '<link rel="apple-touch-icon" href="/touch.png" sizes="180x180">';

    expect(declaredIcon(apple, home)).toBe("https://food.test/touch.png");
    expect(declaredIcon(apple + '<link rel="icon" sizes="any" href="/logo.svg">', home)).toBe(
      "https://food.test/logo.svg"
    );
    expect(declaredIcon('<link rel="icon" href="data:,">', home)).toBeNull();
    expect(declaredIcon("<title>No icons</title>", home)).toBeNull();
  });
});

function ico(image: Buffer) {
  const header = Buffer.alloc(22);

  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = 32;
  header[7] = 32;
  header.writeUInt32LE(image.length, 14);
  header.writeUInt32LE(header.length, 18);

  return Buffer.concat([header, image]);
}

it("rasterises SVG and reads only PNG entries from an ICO", async () => {
  const png = await sharp(svg).png().toBuffer();
  const icon = await makeSiteIcon(svg);

  assert(icon);
  expect(await sharp(icon).metadata()).toMatchObject({ format: "webp", width: 64, height: 64 });
  expect(await makeSiteIcon(ico(png))).toEqual(await makeSiteIcon(png));
  expect(await makeSiteIcon(ico(svg))).toBeNull();
  expect(await makeSiteIcon(ico(png).subarray(0, 21))).toBeNull();
  expect(await makeSiteIcon(Buffer.from("not an image"))).toBeNull();
});

describe("choosing an origin", () => {
  it("finds the HTTPS icon for an HTTP recipe", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url === "https://food.test/favicon.ico"
        ? new Response(svg.toString())
        : new Response(null, { status: 404 })
    );
    expect(await downloadSiteIcon("http://food.test")).toBeInstanceOf(Buffer);
  });

  it("uses an HTTP-only site only for an HTTP recipe", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.startsWith("https:")) throw new TypeError("Connection refused");

      return url.endsWith("/favicon.ico")
        ? new Response(svg.toString())
        : new Response(null, { status: 404 });
    });
    expect(await downloadSiteIcon("http://food.test")).toBeInstanceOf(Buffer);
    expect(await downloadSiteIcon("https://food.test")).toBe("unavailable");
  });

  it.each([404, 503])("stays on HTTPS when the site answered %i", async (status) => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.startsWith("https:") ? new Response(null, { status }) : new Response(svg.toString())
    );
    expect(await downloadSiteIcon("http://food.test")).toBe(
      status === 404 ? "missing" : "unavailable"
    );
  });
});

describe("site responses", () => {
  it.each([new TypeError("fetch failed"), new DOMException("Timed out", "TimeoutError")])(
    "reports an unavailable site on %s",
    async (error) => {
      vi.stubGlobal("fetch", async () => {
        throw error;
      });
      expect(await downloadSiteIcon(home)).toBe("unavailable");
    }
  );

  it("reports a missing icon only when all requests answered", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    expect(await downloadSiteIcon(home)).toBe("missing");
    vi.stubGlobal(
      "fetch",
      async (url: string) =>
        new Response(null, { status: url.endsWith("/favicon.ico") ? 503 : 404 })
    );
    expect(await downloadSiteIcon(home)).toBe("unavailable");
  });

  it("keeps a successful fallback despite an earlier server error", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.endsWith("/apple-touch-icon.png")
        ? new Response(svg.toString())
        : new Response(null, { status: 500 })
    );
    expect(await downloadSiteIcon(home)).toBeInstanceOf(Buffer);
  });
});

describe("visiting a site", () => {
  const base = new RepositoryTestBase("test_fetch_site_icon");
  const originalDir = SERVER_CONFIG.UPLOADS_DIR;
  const visits: string[] = [];
  const pages = new Map<string, Buffer | string>();
  let origin: string;
  const server = http.createServer((request, response) => {
    const url = request.url ?? "/";

    visits.push(url);
    const body = pages.get(url);

    if (url === "/redirect") response.writeHead(302, { Location: "/images/logo.svg" });
    else if (!body) response.writeHead(404);
    response.end(body);
  });

  beforeAll(async () => {
    await base.setup();
    SERVER_CONFIG.UPLOADS_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "site-icons-"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();

    if (!address || typeof address === "string") throw new Error("Missing test server address");
    origin = `http://127.0.0.1:${address.port}`;
  });

  beforeEach(() => {
    config.allowPrivateAddresses = true;
    visits.length = 0;
    pages.clear();
    pages.set("/", '<link rel="icon" href="/redirect">');
    pages.set("/images/logo.svg", svg);
  });

  afterAll(async () => {
    server.close();
    const dir = SERVER_CONFIG.UPLOADS_DIR;

    SERVER_CONFIG.UPLOADS_DIR = originalDir;
    if (dir !== originalDir) await fs.rm(dir, { recursive: true, force: true });
    await base.teardown();
  });

  it("retries network failures the next day and leaves clean misses alone", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    await fetchMissingSiteIcon("https://offline.test");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    await fetchMissingSiteIcon("https://empty.test");
    const tomorrow = new Date(Date.now() + 24 * 60 * 60_000);

    expect(await claimSiteIcon("offline.test", tomorrow)).toBe(true);
    expect(await claimSiteIcon("empty.test", tomorrow)).toBe(false);
  });

  it("refuses a private address before it reaches the site", async () => {
    config.allowPrivateAddresses = false;
    expect(await downloadSiteIcon(origin)).toBe("unavailable");
    expect(visits).toEqual([]);
  });

  it("reads a declared icon from the head of a page longer than one MiB", async () => {
    pages.set(
      "/",
      '<head><link rel="icon" href="/images/logo.svg"></head>' + " ".repeat(1024 * 1024)
    );
    expect(await downloadSiteIcon(origin)).toEqual(await makeSiteIcon(svg));
  });

  it("falls back in order when the declared image is oversized and the touch icon unreadable", async () => {
    pages.set("/images/logo.svg", Buffer.concat([svg, Buffer.alloc(1024 * 1024, 32)]));
    pages.set("/apple-touch-icon.png", "missing");
    pages.set("/favicon.ico", ico(await sharp(svg).png().toBuffer()));
    expect(await downloadSiteIcon(origin)).toBeInstanceOf(Buffer);
    expect(visits).toEqual([
      "/",
      "/redirect",
      "/images/logo.svg",
      "/apple-touch-icon.png",
      "/favicon.ico",
    ]);
  });

  it("stores one content-addressed file and visits once for concurrent requests", async () => {
    await Promise.all([fetchMissingSiteIcon(origin), fetchMissingSiteIcon(origin)]);
    await fetchMissingSiteIcon(origin);
    expect(visits).toEqual(["/", "/redirect", "/images/logo.svg"]);
    const icon = await makeSiteIcon(svg);

    assert(icon);
    const file = iconFileName(icon);

    expect(await getSiteIconAddress(origin)).toBe(`/site-icons/${file}`);
    expect(await fs.readFile(path.join(SERVER_CONFIG.UPLOADS_DIR, "site-icons", file))).toEqual(
      icon
    );
  });
});

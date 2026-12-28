import JSZip from "jszip";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  deleteCookbookSession,
  DRMProtectedCookbookError,
  loadCookbookSession,
  parseCookbookUpload,
  readCookbookMediaBytes,
  readCookbookSectionText,
} from "@norish/shared-server/cookbook-import/index";

async function makeJpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 120, b: 60 } },
  })
    .jpeg()
    .toBuffer();
}

async function buildSampleEpub(options?: { drm?: boolean }): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?>
    <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
      <rootfiles>
        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
      </rootfiles>
    </container>`
  );

  if (options?.drm) {
    zip.file(
      "META-INF/encryption.xml",
      `<encryption><EncryptedData><CipherData/></EncryptedData></encryption>`
    );
  }

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="utf-8"?>
    <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:title>Test Pasta Book</dc:title>
        <dc:creator>Chef Test</dc:creator>
        <meta name="cover" content="cover-img"/>
      </metadata>
      <manifest>
        <item id="cover-img" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
        <item id="dish-1" href="images/dish1.jpg" media-type="image/jpeg"/>
        <item id="dish-2" href="images/dish2.jpg" media-type="image/jpeg"/>
        <item id="ornament" href="images/icon.jpg" media-type="image/jpeg"/>
        <item id="intro" href="intro.xhtml" media-type="application/xhtml+xml"/>
        <item id="recipes" href="recipes.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine>
        <itemref idref="intro"/>
        <itemref idref="recipes"/>
      </spine>
    </package>`
  );

  zip.file("OEBPS/images/cover.jpg", await makeJpeg(400, 600));
  zip.file("OEBPS/images/dish1.jpg", await makeJpeg(500, 400));
  zip.file("OEBPS/images/dish2.jpg", await makeJpeg(500, 400));
  zip.file("OEBPS/images/icon.jpg", await makeJpeg(40, 40));

  zip.file(
    "OEBPS/intro.xhtml",
    `<html><body><h1>Foreword</h1><p>Welcome to this test cookbook about seasonal cooking.</p></body></html>`
  );

  zip.file(
    "OEBPS/recipes.xhtml",
    `<html><body>
      <h1>Pasta Recipes</h1>
      <section class="recipe" id="r1">
        <span role="doc-pagebreak" aria-label="12"></span>
        <h2>Garlic Spaghetti</h2>
        <p>Serves 4. Preparation time: 10 mins. Cooking time: 15 mins.</p>
        <ul><li>400g spaghetti</li><li>3 cloves garlic</li><li>2 tbsp olive oil</li></ul>
        <p>Boil spaghetti in salted water. Gently cook garlic in olive oil and toss together.</p>
        <img src="images/icon.jpg" alt="ornament"/>
        <figure><img src="images/dish1.jpg" alt="Garlic Spaghetti"/></figure>
      </section>
      <figure><img src="images/dish2.jpg" alt="Tomato Rigatoni"/></figure>
      <section class="recipe" id="r2">
        <span role="doc-pagebreak" aria-label="14"></span>
        <h2>Tomato Rigatoni</h2>
        <p>Serves 4. Ingredients: 400g rigatoni, 2 cups crushed tomatoes, 1 tbsp olive oil.</p>
        <p>Simmer tomatoes for 20 minutes and toss with al dente rigatoni.</p>
      </section>
    </body></html>`
  );

  return zip.generateAsync({ type: "nodebuffer" });
}

describe("cookbook-import EPUB parser & session staging", () => {
  it("splits multi-section chapters, pairs adjacent dish photos, filters ornaments, and pre-selects recipes", async () => {
    const epubBuffer = await buildSampleEpub();
    const preview = await parseCookbookUpload(epubBuffer, "test-pasta.epub", "user-1");

    try {
      expect(preview.format).toBe("epub");
      expect(preview.title).toBe("Test Pasta Book");
      expect(preview.author).toBe("Chef Test");
      expect(preview.coverDataUrl).toMatch(/^data:image\/jpeg;base64,/);
      expect(preview.excludedOrnaments).toBe(1);

      const foreword = preview.sections.find((s) => s.title === "Foreword");
      expect(foreword?.selectedByDefault).toBe(false);

      const garlic = preview.sections.find((s) => s.title === "Garlic Spaghetti");
      const tomato = preview.sections.find((s) => s.title === "Tomato Rigatoni");
      expect(garlic?.selectedByDefault).toBe(true);
      expect(garlic?.page).toBe(12);
      expect(garlic?.imageCount).toBe(1);

      expect(tomato?.selectedByDefault).toBe(true);
      expect(tomato?.page).toBe(14);
      expect(tomato?.imageCount).toBe(1);

      const meta = await loadCookbookSession(preview.sessionId, "user-1");
      const stagedGarlic = meta.sections.find((s) => s.id === garlic?.id);
      expect(stagedGarlic).toBeDefined();

      const text = await readCookbookSectionText(preview.sessionId, stagedGarlic!.textFile);
      expect(text).toContain("400g spaghetti");

      const imgBytes = await readCookbookMediaBytes(
        preview.sessionId,
        stagedGarlic!.imageFiles[0]!
      );
      expect(imgBytes.byteLength).toBeGreaterThan(100);

      // Enforces session ownership
      await expect(loadCookbookSession(preview.sessionId, "other-user")).rejects.toThrow();
    } finally {
      await deleteCookbookSession(preview.sessionId);
    }
  });

  it("rejects DRM-encrypted EPUB files", async () => {
    const drmBuffer = await buildSampleEpub({ drm: true });

    await expect(parseCookbookUpload(drmBuffer, "drm.epub", "user-1")).rejects.toThrow(
      DRMProtectedCookbookError
    );
  });
});

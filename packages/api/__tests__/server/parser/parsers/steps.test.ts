// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { collectSteps, downloadStepImages, parseSteps } from "@norish/api/parser/parsers/steps";
import { downloadStepImage } from "@norish/shared-server/media/storage";
import { MAX_STEP_IMAGES } from "@norish/shared/contracts/zod";

vi.mock("@norish/shared-server/media/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/media/storage")>()),
  downloadStepImage: vi.fn(),
}));

const downloadStepImageMock = vi.mocked(downloadStepImage);

describe("parseSteps step images", () => {
  it("reads a HowToStep image as a URL, an ImageObject or an array of either", () => {
    const steps = parseSteps(
      [
        { "@type": "HowToStep", text: "Chop", image: "https://cdn.test/a.jpg" },
        {
          "@type": "HowToStep",
          text: "Fry",
          image: { "@type": "ImageObject", url: "https://cdn.test/b.jpg" },
        },
        {
          "@type": "HowToStep",
          text: "Serve",
          image: ["https://cdn.test/c.jpg", { contentUrl: "https://cdn.test/d.jpg" }],
        },
        { "@type": "HowToStep", text: "Eat" },
        "Wash up",
      ],
      "metric"
    );

    expect(steps.map((s) => s.imageUrls)).toEqual([
      ["https://cdn.test/a.jpg"],
      ["https://cdn.test/b.jpg"],
      ["https://cdn.test/c.jpg", "https://cdn.test/d.jpg"],
      [],
      [],
    ]);
  });

  it("gives a section's image to its first step, not its heading", () => {
    const steps = parseSteps(
      [
        {
          "@type": "HowToSection",
          name: "Sauce",
          image: "https://cdn.test/section.jpg",
          itemListElement: [
            { "@type": "HowToStep", text: "Simmer", image: "https://cdn.test/simmer.jpg" },
            { "@type": "HowToStep", text: "Season" },
          ],
        },
        { "@type": "HowToStep", text: "Plate" },
      ],
      "metric"
    );

    expect(steps.map((s) => [s.step, s.imageUrls])).toEqual([
      ["# Sauce", []],
      ["Simmer", ["https://cdn.test/section.jpg", "https://cdn.test/simmer.jpg"]],
      ["Season", []],
      ["Plate", []],
    ]);
  });

  it("keeps a dropped duplicate's images on the step it repeats", () => {
    const steps = parseSteps(
      [
        { "@type": "HowToStep", text: "Stir", image: "https://cdn.test/1.jpg" },
        { "@type": "HowToStep", text: "stir", image: "https://cdn.test/2.jpg" },
      ],
      "metric"
    );

    expect(steps).toHaveLength(1);
    expect(steps[0]?.imageUrls).toEqual(["https://cdn.test/1.jpg", "https://cdn.test/2.jpg"]);
  });

  it("drops a repeated step whatever its case, but keeps a repeated heading", () => {
    const steps = parseSteps(["# Dough", "Rest", "# Dough", " rest ", "Bake"], "metric");

    expect(steps.map((s) => s.step)).toEqual(["# Dough", "Rest", "# Dough", "Bake"]);
  });

  it("reads the same step texts with and without photos", () => {
    const steps = [
      { "@type": "HowToStep", name: "Chop.", text: "Chop." },
      { "@type": "HowToStep", name: "Rest", text: "Leave for an hour." },
      {
        "@type": "HowToStep",
        text: "Fry.",
        itemListElement: [{ "@type": "HowToTip", text: "Use butter." }],
      },
    ];
    const withPhotos = steps.map((step) => ({ ...step, image: "https://cdn.test/a.jpg" }));
    const texts = ["Chop.", "**Rest:** Leave for an hour.", "Fry.", "Use butter."];

    expect(collectSteps(steps)).toEqual(texts);
    expect(collectSteps([...withPhotos, { "@type": "HowToStep", image: "x" }])).toEqual(texts);
  });

  it.each([
    ["Marinate the chicken.", "Marinate the chicken."],
    ["Marinate the chicken", "Marinate the chicken."],
    ["Marinate the chicken in…", "Marinate the chicken in the lemon juice."],
    ["Marinate the chicken in...", "Marinate the chicken in the lemon juice."],
    ["Step 1", "Mix the flour."],
    ["2.", "Mix the flour."],
    ["Schritt 3:", "Das Mehl mischen."],
    ["Étape 4", "Mélanger la farine."],
    ["5. lépés", "Keverd össze a lisztet."],
    ["6단계", "밀가루를 섞는다."],
    ["الخطوة ٧", "اخلط الدقيق."],
  ])("leaves out the name %s, which adds nothing to the text", (name, text) => {
    expect(collectSteps([{ "@type": "HowToStep", name, text }])).toEqual([text]);
  });

  it.each(["Make the sauce", "Day 1", "Layer 2", "Step 1: Make the dough", "Measure"])(
    "keeps the name %s",
    (name) => {
      const text = "Measure out each ingredient.";

      expect(collectSteps([{ "@type": "HowToStep", name, text }])).toEqual([
        `**${name}:** ${text}`,
      ]);
    }
  );

  it("drops the step numbers a list gives as lines of their own", () => {
    expect(
      collectSteps(["Step 1", "Mix the flour.", "Step 2", "Bake 30 minutes.", "Step 3: Serve."])
    ).toEqual(["Mix the flour.", "Bake 30 minutes.", "Step 3: Serve."]);
  });

  it("gives a numbered step's photo to the first direction inside it", () => {
    const steps = parseSteps(
      [
        {
          "@type": "HowToStep",
          name: "Step 1",
          image: "https://cdn.test/a.jpg",
          itemListElement: [
            { "@type": "HowToDirection", text: "Mix the flour." },
            { "@type": "HowToDirection", text: "Add the milk." },
          ],
        },
      ],
      "metric"
    );

    expect(steps.map((s) => [s.step, s.imageUrls])).toEqual([
      ["Mix the flour.", ["https://cdn.test/a.jpg"]],
      ["Add the milk.", []],
    ]);
  });

  it("ignores images in collectSteps", () => {
    expect(
      collectSteps([{ "@type": "HowToStep", text: "Stir", image: "https://cdn.test/1.jpg" }])
    ).toEqual(["Stir"]);
  });
});

describe("downloadStepImages", () => {
  beforeEach(() => {
    downloadStepImageMock.mockReset();
  });

  it("stores each step's photos and drops only the ones that fail", async () => {
    downloadStepImageMock.mockImplementation(async (url) => {
      if (url.includes("broken")) throw new Error("404");

      return `/recipes/r1/steps/${url.split("/").pop()}`;
    });

    const steps = await downloadStepImages(
      parseSteps(
        [
          {
            "@type": "HowToStep",
            text: "Chop",
            image: ["https://cdn.test/broken.jpg", "https://cdn.test/a.jpg"],
          },
          { "@type": "HowToStep", text: "Fry" },
        ],
        "metric"
      ),
      "r1"
    );

    expect(steps).toEqual([
      {
        step: "Chop",
        systemUsed: "metric",
        order: 1,
        images: [{ image: "/recipes/r1/steps/a.jpg", order: 0 }],
      },
      { step: "Fry", systemUsed: "metric", order: 2, images: [] },
    ]);
    expect(downloadStepImageMock).toHaveBeenCalledWith("https://cdn.test/a.jpg", "r1");
  });

  it("downloads at most MAX_STEP_IMAGES photos per step, even when some fail", async () => {
    downloadStepImageMock.mockImplementation(async (url) => {
      if (url.includes("broken")) throw new Error("404");

      return `/recipes/r1/steps/${url.split("/").pop()}`;
    });
    const urls = [
      "https://cdn.test/broken.jpg",
      ...Array.from({ length: MAX_STEP_IMAGES + 2 }, (_, i) => `https://cdn.test/${i}.jpg`),
    ];

    const [step] = await downloadStepImages(
      parseSteps([{ "@type": "HowToStep", text: "Chop", image: urls }], "metric"),
      "r1"
    );

    expect(downloadStepImageMock).toHaveBeenCalledTimes(MAX_STEP_IMAGES);
    expect(step?.images.map((i) => i.image)).toEqual(
      urls.slice(1, MAX_STEP_IMAGES).map((u) => `/recipes/r1/steps/${u.split("/").pop()}`)
    );
  });

  const stepsWith = (images: string[][]) =>
    parseSteps(
      images.map((image, i) => ({ "@type": "HowToStep", text: `Step ${i}`, image })),
      "metric"
    );

  it("downloads three at a time across the steps and keeps the photos in order", async () => {
    let live = 0;
    let most = 0;

    downloadStepImageMock.mockImplementation(async (url) => {
      const n = Number(url.split("/").pop());

      most = Math.max(most, ++live);
      // Later photos finish first.
      await new Promise((resolve) => setTimeout(resolve, 20 - n));
      live--;

      return `/recipes/r1/steps/${n}.jpg`;
    });

    const steps = await downloadStepImages(
      stepsWith([0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => `https://cdn.test/${i * 3 + j}`))),
      "r1"
    );

    expect(most).toBe(3);
    expect(steps.map((step) => step.images)).toEqual(
      [0, 1, 2, 3].map((i) =>
        [0, 1, 2].map((j) => ({ image: `/recipes/r1/steps/${i * 3 + j}.jpg`, order: j }))
      )
    );
  });

  it("keeps a repeated photo on its first step only and downloads it once", async () => {
    // Two addresses of one photo store the same file.
    downloadStepImageMock.mockImplementation(
      async (url) => `/recipes/r1/steps/${url.split("/").pop()!.split("?")[0]}`
    );

    const steps = await downloadStepImages(
      stepsWith([
        ["https://cdn.test/dish.jpg"],
        ["https://cdn.test/dish.jpg", "https://cdn.test/fry.jpg"],
        ["https://cdn.test/dish.jpg?w=2"],
      ]),
      "r1"
    );

    expect(downloadStepImageMock).toHaveBeenCalledTimes(3);
    expect(steps.map((step) => step.images)).toEqual([
      [{ image: "/recipes/r1/steps/dish.jpg", order: 0 }],
      [{ image: "/recipes/r1/steps/fry.jpg", order: 0 }],
      [],
    ]);
  });

  it("starts no photo once the time budget is spent", async () => {
    vi.useFakeTimers();

    try {
      downloadStepImageMock.mockImplementation(async (url) => {
        await new Promise((resolve) => setTimeout(resolve, 30_000));

        return `/recipes/r1/steps/${url.split("/").pop()}`;
      });

      const download = downloadStepImages(
        stepsWith(Array.from({ length: 40 }, (_, i) => [`https://cdn.test/${i}.jpg`])),
        "r1"
      );

      await vi.advanceTimersByTimeAsync(60_000);
      const steps = await download;

      expect(downloadStepImageMock).toHaveBeenCalledTimes(6);
      expect(steps).toHaveLength(40);
      expect(steps.flatMap((step) => step.images)).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });
});

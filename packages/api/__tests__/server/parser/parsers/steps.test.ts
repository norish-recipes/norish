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
});

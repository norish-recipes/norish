import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { ReadonlyStepsList } from "@/features/recipes/components/read-only/readonly-steps-list";

vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences()
);
vi.mock("@/features/recipes/components/read-only/smart-instruction", () => ({
  SmartInstruction: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("@/features/recipes/components/media/image-lightbox", () => ({
  default: () => null,
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
}));
vi.mock("@/hooks/use-unit-formatter", () => ({
  useUnitFormatter: () => ({
    formatUnitOnly: (unit: string | null | undefined) => unit ?? "",
  }),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string, values?: { count?: number }) =>
    values?.count === undefined ? key : `${key}: ${values.count}`,
}));

const LINES = [
  { ingredientName: "water", amount: 50, unit: "ml", systemUsed: "metric", order: 0 },
  { ingredientName: "salt", amount: null, unit: null, systemUsed: "metric", order: 1 },
  { ingredientName: "flour", amount: 300, unit: "g", systemUsed: "metric", order: 2 },
];

/** The opened lines' text, after a tap on the step's line. */
function openedLines(): string[] {
  fireEvent.click(screen.getByRole("button", { expanded: false }));

  return screen
    .getAllByRole("listitem")
    .flatMap((item) =>
      item.closest("[data-slot='step-ingredients']") ? [item.textContent ?? ""] : []
    );
}

function renderSteps(
  steps: React.ComponentProps<typeof ReadonlyStepsList>["steps"],
  ingredients = LINES
) {
  return render(<ReadonlyStepsList ingredients={ingredients} steps={steps} systemUsed="metric" />);
}

describe("Step Ingredients under steps", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders the derived amount beneath the step", () => {
    renderSteps([
      {
        step: "Add half the water.",
        systemUsed: "metric",
        order: 0,
        stepIngredients: [{ ingredientOrder: 0, share: 0.5, order: 0 }],
      },
    ]);

    // 0.5 × 50 ml, derived at display time — never stored.
    expect(openedLines()).toEqual(["25 ml water"]);
  });

  it("shows the name only for a line with no amount", () => {
    renderSteps([
      {
        step: "Season with the salt.",
        systemUsed: "metric",
        order: 0,
        stepIngredients: [{ ingredientOrder: 1, share: 1, order: 0 }],
      },
    ]);

    expect(openedLines()).toEqual(["salt"]);
  });

  it("lists every line an aggregate step references, in reference order", () => {
    renderSteps([
      {
        step: "Combine the dry ingredients with the water.",
        systemUsed: "metric",
        order: 0,
        stepIngredients: [
          { ingredientOrder: 2, share: 1, order: 0 },
          { ingredientOrder: 0, share: 0.5, order: 1 },
        ],
      },
    ]);

    expect(openedLines()).toEqual(["300 g flour", "25 ml water"]);
  });

  it("renders nothing extra for a step without references", () => {
    renderSteps([{ step: "Serve.", systemUsed: "metric", order: 0 }]);

    expect(screen.getByText("Serve.")).toBeInTheDocument();
    expect(screen.queryByText(/water|flour|salt/)).not.toBeInTheDocument();
  });

  it("follows an edit to the line's amount without the reference changing", () => {
    const steps = [
      {
        step: "Add half the water.",
        systemUsed: "metric",
        order: 0,
        stepIngredients: [{ ingredientOrder: 0, share: 0.5, order: 0 }],
      },
    ];
    const { rerender } = renderSteps(steps);

    expect(openedLines()).toEqual(["25 ml water"]);

    rerender(
      <ReadonlyStepsList
        ingredients={LINES.map((line) => (line.order === 0 ? { ...line, amount: 80 } : line))}
        steps={steps}
        systemUsed="metric"
      />
    );

    expect(document.querySelector('[data-slot="step-ingredients"]')).toHaveTextContent(
      "40 ml water"
    );
  });

  it("names as many as fit whole, says how many more, and folds open beneath the names", () => {
    const lines = ["water", "salt", "flour", "yeast", "oil"].map((ingredientName, order) => ({
      ingredientName,
      amount: null,
      unit: null,
      systemUsed: "metric",
      order,
    }));

    // 220px holds three 50px names and the "+N", not a fourth.
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(220);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
      this: HTMLElement
    ) {
      return { name: 50, separator: 10, more: 20 }[this.dataset.fit ?? ""] ?? 0;
    });

    renderSteps(
      [
        {
          step: "Mix everything.",
          systemUsed: "metric",
          order: 0,
          stepIngredients: lines.map((line) => ({
            ingredientOrder: line.order,
            share: 1,
            order: line.order,
          })),
        },
      ],
      lines
    );

    expect(screen.getByRole("button", { expanded: false })).toHaveAccessibleName(
      "water,salt,flour+2"
    );
    expect(screen.getByText("yeast").parentElement).toHaveClass("invisible");
    expect(screen.getByText("flour").parentElement).not.toHaveClass("invisible");
    expect(openedLines()).toEqual(["water", "salt", "flour", "yeast", "oil"]);
    expect(screen.getByRole("button", { expanded: true })).toHaveAccessibleName(
      "water,salt,flour+2"
    );
  });

  it("leaves blank names out of the line, and counts the lines when every name is blank", () => {
    const lines = ["", "salt", " "].map((ingredientName, order) => ({
      ingredientName,
      amount: null,
      unit: null,
      systemUsed: "metric",
      order,
    }));
    const step = (refs: number[]) => ({
      step: "Mix everything.",
      systemUsed: "metric",
      order: 0,
      stepIngredients: refs.map((order) => ({ ingredientOrder: order, share: 1, order })),
    });

    const { unmount } = renderSteps([step([0, 1, 2])], lines);

    expect(screen.getByRole("button", { expanded: false })).toHaveAccessibleName("salt+2");
    unmount();

    renderSteps([step([0, 2])], lines);
    expect(screen.getByRole("button", { expanded: false })).toHaveAccessibleName(
      "stepIngredients: 2"
    );
  });

  it("opens the line without marking the step done", () => {
    render(
      <ReadonlyStepsList
        interactive
        ingredients={LINES}
        steps={[
          {
            step: "Add half the water.",
            systemUsed: "metric",
            order: 0,
            stepIngredients: [{ ingredientOrder: 0, share: 0.5, order: 0 }],
          },
        ]}
        systemUsed="metric"
      />
    );

    fireEvent.click(screen.getByRole("button", { expanded: false }));

    expect(screen.getByRole("button", { pressed: false })).toBeInTheDocument();
  });
});

describe("Steps", () => {
  it("starts the line with the names when no food shows an icon", () => {
    renderSteps([
      {
        step: "Add the water.",
        systemUsed: "metric",
        order: 0,
        stepIngredients: [{ ingredientOrder: 0, share: 1, order: 0 }],
      },
    ]);

    expect(screen.getByRole("button", { expanded: false }).firstElementChild).toHaveTextContent(
      "water"
    );
  });

  it("draws no separator between steps", () => {
    renderSteps([
      { step: "Boil the water.", systemUsed: "metric", order: 0 },
      { step: "Add the salt.", systemUsed: "metric", order: 1 },
    ]);

    for (const item of screen.getAllByRole("listitem")) {
      expect(item.className).not.toMatch(/\bborder/);
    }
  });
});

describe("a done step", () => {
  it("strikes through and keeps its numeral, with no tick", () => {
    render(
      <ReadonlyStepsList
        interactive
        steps={[
          { step: "# Sauce", systemUsed: "metric", order: 0 },
          { step: "Whisk it.", systemUsed: "metric", order: 1 },
          { step: "Pour it.", systemUsed: "metric", order: 2 },
        ]}
        systemUsed="metric"
      />
    );
    const [first] = screen.getAllByRole("button");

    fireEvent.click(first!);

    expect(first).toHaveAttribute("aria-pressed", "true");
    // Headings are not counted, so the two steps read "of 2".
    expect(first).toHaveTextContent("1stepOfWhisk it.");
    expect(screen.getByText("Whisk it.").parentElement).toHaveClass("line-through");
    expect(first!.querySelector("svg")).toBeNull();
  });
});

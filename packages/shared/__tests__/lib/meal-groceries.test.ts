import { describe, expect, it } from "vitest";

import type { FollowedLine, MealShare } from "../../src/lib/meal-groceries";
import { followServings } from "../../src/lib/meal-groceries";

const share = (over: Partial<MealShare> = {}): MealShare => {
  const added = { amount: 500, servings: 4, ...over };

  return {
    id: "s1",
    groceryId: "mince",
    recipeIngredientId: "line",
    name: "mince",
    unit: "gram",
    held: added.amount ?? 1,
    heldServings: added.servings,
    off: false,
    ...added,
  };
};
const line = (over: Partial<FollowedLine> = {}): FollowedLine => ({
  id: "mince",
  amount: 500,
  isDone: false,
  shared: false,
  ...over,
});

/** The change as the list and the shares hold it, for the next one to start from. */
function follow(shares: MealShare[], lines: FollowedLine[], servings: number) {
  const changes = followServings(shares, lines, servings);
  const { changed, gone, added, held } = changes;

  return {
    changes,
    shares: [
      ...shares.map((s) =>
        held.has(s.id) ? { ...s, held: held.get(s.id)!, heldServings: servings } : s
      ),
      ...added.map(({ amount }, index) =>
        share({
          id: `extra-${servings}-${index}`,
          groceryId: `extra-${servings}`,
          amount: 0,
          servings,
          held: amount,
          heldServings: servings,
        })
      ),
    ],
    lines: [
      ...lines
        .filter(({ id }) => !gone.includes(id))
        .map((l) => ({ ...l, amount: changed.find(({ id }) => id === l.id)?.amount ?? l.amount })),
      ...added.map(({ amount }) => line({ id: `extra-${servings}`, amount })),
    ],
  };
}

const amounts = (lines: FollowedLine[]) => lines.map(({ amount, isDone }) => [amount, isDone]);

describe("followServings", () => {
  it("servings 4 to 6, 500 g open: 750 g", () => {
    expect(followServings([share()], [line()], 6).changed).toEqual([{ id: "mince", amount: 750 }]);
  });

  it("the same, changed by hand to 600 g: 850 g", () => {
    expect(followServings([share()], [line({ amount: 600 })], 6).changed).toEqual([
      { id: "mince", amount: 850 },
    ]);
  });

  it("the same, 500 g ticked off: the ticked line stays, a new open one asks for 250 g", () => {
    const { changes } = follow([share()], [line({ isDone: true })], 6);

    expect(changes).toMatchObject({ changed: [], gone: [], added: [{ amount: 250 }] });
  });

  it("the same, ticked off and cleared: still counts as bought", () => {
    expect(followServings([share()], [], 6).added).toMatchObject([{ amount: 250 }]);
  });

  it("servings lowered: open lines go down, ticked ones never change", () => {
    expect(followServings([share()], [line()], 2).changed).toEqual([{ id: "mince", amount: 250 }]);
    expect(follow([share()], [line({ isDone: true })], 2).lines).toEqual([line({ isDone: true })]);
  });

  it("a line deleted while open stays off, whatever the servings become", () => {
    for (const servings of [2, 6, 0]) {
      expect(followServings([share({ off: true })], [], servings)).toMatchObject({
        changed: [],
        gone: [],
        added: [],
      });
    }
  });

  it("a line deleted after a change in thirds leaves no crumb to add", () => {
    const thirds = follow([share({ amount: 100, servings: 3 })], [line({ amount: 100 })], 7);
    const off = thirds.shares.map((s) => ({ ...s, off: true }));

    for (let servings = 1; servings < 40; servings += 1) {
      expect(followServings(off, [], servings).added).toEqual([]);
    }
  });

  it("meal deleted: a line only for it goes, also when changed by hand or without an amount", () => {
    expect(followServings([share()], [line({ amount: 600 })], 0).gone).toEqual(["mince"]);
    expect(followServings([share({ amount: null })], [line({ amount: null })], 0).gone).toEqual([
      "mince",
    ]);
  });

  it("meal deleted: its share comes off a line that holds more, and ticked lines stay", () => {
    const shared = line({ amount: 1000, shared: true });

    expect(followServings([share()], [shared], 0)).toMatchObject({
      changed: [{ id: "mince", amount: 500 }],
      gone: [],
    });
    expect(followServings([share()], [line({ isDone: true })], 0)).toMatchObject({
      changed: [],
      gone: [],
    });
  });

  it("a shared line cut by hand below what comes off keeps its amount", () => {
    const cut = line({ amount: 300, shared: true });

    expect(followServings([share()], [cut], 0)).toMatchObject({ changed: [], gone: [] });
  });

  it("a line cut by hand below the difference stays, and comes back with the servings", () => {
    const down = follow([share()], [line({ amount: 100 })], 2);

    expect(amounts(down.lines)).toEqual([[100, false]]);
    expect(amounts(follow(down.shares, down.lines, 6).lines)).toEqual([[350, false]]);
  });

  it.each([3, 7, 1, 9])("4 to %i servings and back is the amount it was", (servings) => {
    for (const amount of [500, 1, 0.333]) {
      const there = follow([share({ amount })], [line({ amount })], servings);

      expect(amounts(follow(there.shares, there.lines, 4).lines)).toEqual([[amount, false]]);
    }
  });

  it("an extra goes when it is no longer needed, and is asked for again when it is", () => {
    const up = follow([share()], [line({ isDone: true })], 6);
    const down = follow(up.shares, up.lines, 4);
    const again = follow(down.shares, down.lines, 6);

    expect(amounts(down.lines)).toEqual([[500, true]]);
    expect(amounts(again.lines)).toEqual([
      [500, true],
      [250, false],
    ]);
  });

  it("lowering takes from the extra first, and a ticked extra counts as bought", () => {
    const up = follow([share()], [line({ isDone: true })], 6);
    const reopened = up.lines.map((l) => ({ ...l, isDone: false }));
    const ticked = up.lines.map((l) => ({ ...l, isDone: true }));

    expect(amounts(follow(up.shares, reopened, 5).lines)).toEqual([
      [500, false],
      [125, false],
    ]);
    expect(followServings(up.shares, ticked, 8).added).toMatchObject([{ amount: 250 }]);
  });

  it("an extra deleted while open stays off in proportion, and never comes back at its servings", () => {
    const up = follow([share()], [line({ isDone: true })], 6);
    const shares = up.shares.map((s) => (s.amount === 0 ? { ...s, off: true } : s));

    expect(followServings(shares, [line({ isDone: true })], 6).added).toEqual([]);
    expect(followServings(shares, [line({ isDone: true })], 4).added).toEqual([]);
  });

  it("the extra stays when the line it was added beside is deleted while open", () => {
    const up = follow([share()], [line({ isDone: true })], 6);
    const shares = up.shares.map((s) => (s.amount === 0 ? s : { ...s, off: true }));

    expect(amounts(follow(shares, up.lines.slice(1), 6).lines)).toEqual([[250, false]]);
  });

  it("the same meal added twice counts what was bought of either", () => {
    const shares = [share({ groceryId: "bought" }), share({ id: "s2" })];

    expect(
      followServings(shares, [line({ id: "bought", isDone: true }), line()], 3).changed
    ).toEqual([{ id: "mince", amount: 250 }]);
  });

  it("a line without an amount never changes with servings", () => {
    for (const isDone of [false, true]) {
      expect(
        followServings([share({ amount: null })], [line({ amount: null, isDone })], 8)
      ).toMatchObject({ changed: [], gone: [], added: [] });
    }
    expect(followServings([share()], [line({ amount: null })], 8).changed).toEqual([]);
  });

  it("leaves a line alone rather than outgrow what a grocery can hold", () => {
    expect(followServings([share()], [line()], 2_000_000_000).changed).toEqual([]);
  });
});

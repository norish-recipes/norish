import { describe, expect, it } from "vitest";

import type { FollowedLine, MealShare } from "../../src/lib/meal-groceries";
import { followServings } from "../../src/lib/meal-groceries";
import { seeded } from "./generated-lines";

const share = (over: Partial<MealShare> = {}): MealShare => {
  const added = { amount: 500, servings: 4, ...over };

  return {
    id: "s1",
    groceryId: "mince",
    recipeIngredientId: "line",
    name: "mince",
    unit: "gram",
    held: added.amount ?? 1,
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

let extras = 0;

/** The change as the list and the shares hold it, for the next one to start from. */
function follow(shares: MealShare[], lines: FollowedLine[], servings: number) {
  const changes = followServings(shares, lines, servings);
  const { changed, gone, added, held } = changes;
  const extraId = `extra-${(extras += 1)}`;

  return {
    changes,
    shares: [
      ...shares.map((s) => ({ ...s, held: held.get(s.id) ?? s.held })),
      ...added.map(({ amount }) =>
        share({
          id: extraId,
          groceryId: extraId,
          amount: 0,
          servings,
          held: amount,
        })
      ),
    ],
    lines: [
      ...lines
        .filter(({ id }) => !gone.includes(id))
        .map((l) => ({ ...l, amount: changed.find(({ id }) => id === l.id)?.amount ?? l.amount })),
      ...added.map(({ amount }) => line({ id: extraId, amount })),
    ],
  };
}

/** The meal at each of these servings in turn. */
const along = (shares: MealShare[], lines: FollowedLine[], path: readonly number[]): Groceries =>
  path.reduce<Groceries>((state, servings) => follow(state.shares, state.lines, servings), {
    shares,
    lines,
  });

const amounts = (lines: FollowedLine[]) => lines.map(({ amount, isDone }) => [amount, isDone]);

const ticked = (lines: FollowedLine[]) => lines.filter(({ isDone }) => isDone);
const openTotal = (lines: FollowedLine[]) =>
  lines.reduce((sum, { amount, isDone }) => sum + (isDone ? 0 : (amount ?? 0)), 0);

type Groceries = { shares: MealShare[]; lines: FollowedLine[] };

/** An add for the meal: on an open line where it merges into one, else on a line of its own. */
function addTo(
  { shares, lines }: Groceries,
  amount: number,
  at: number,
  id: string,
  merge: boolean
) {
  const into = merge ? lines.find(({ isDone }) => !isDone) : undefined;

  return {
    shares: [...shares, share({ id, groceryId: into?.id ?? id, amount, servings: at })],
    lines: into
      ? lines.map((l) => (l === into ? { ...l, amount: (l.amount ?? 1) + amount } : l))
      : [...lines, line({ id, amount })],
  };
}

/**
 * What the open lines come to at `servings`, worked out from the rule rather than by following: what
 * was added by hand stays, what was cut by hand comes off what the meal needs.
 */
function expectedOpen({ shares, lines }: Groceries, servings: number) {
  const open = new Set(lines.filter(({ isDone }) => !isDone).map(({ id }) => id));
  const sum = (own: MealShare[], of: (s: MealShare) => number) =>
    own.reduce((total, s) => total + of(s), 0);
  const [onOpen, bought] = [true, false].map((is) =>
    shares.filter((s) => open.has(s.groceryId!) === is)
  );
  const byHand = lines.flatMap((l) =>
    l.isDone || l.amount === null
      ? []
      : [
          l.amount -
            sum(
              onOpen!.filter((s) => s.groceryId === l.id),
              (s) => s.held
            ),
        ]
  );
  const raised = byHand.reduce((total, by) => total + Math.max(0, by), 0);
  const cut = byHand.reduce((total, by) => total + Math.max(0, -by), 0);
  const unasked = sum(
    onOpen!.filter((s) => lines.find(({ id }) => id === s.groceryId)!.amount === null),
    (s) => s.held
  );
  const wanted = sum(shares, (s) => (s.amount! * servings) / s.servings);

  // A food only on open lines without an amount asks for nothing.
  if (shares.length > 0 && bought!.length === 0 && byHand.length === 0) return 0;

  return raised + Math.max(0, wanted - sum(bought!, (s) => s.held) - unasked - cut);
}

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

  it("a line cut by hand below the difference goes, and a rise asks for the need less the cut", () => {
    const at4 = share({ amount: 400 });
    const down = follow([at4], [line({ amount: 150 })], 2);

    expect(down.lines).toEqual([]);
    // 300 g for 3, less the 250 g cut by hand, as going straight from 4 to 3 gives.
    expect(amounts(follow(down.shares, down.lines, 3).lines)).toEqual([[50, false]]);
    expect(amounts(follow([at4], [line({ amount: 260 })], 2).lines)).toEqual([[60, false]]);
  });

  it("a line cut by hand that went counts for nothing, whatever way servings go", () => {
    for (const [path, lines] of [
      [[2], []],
      [[1, 2], []],
      [[8], [[600, false]]],
      [[1, 8], [[600, false]]],
    ] as const) {
      expect(amounts(along([share()], [line({ amount: 100 })], path).lines)).toEqual(lines);
    }
  });

  it("an extra raised by hand keeps what was added to it when no more is needed", () => {
    const up = follow([share()], [line({ isDone: true })], 6);
    const raised = up.lines.map((l) => (l.isDone ? l : { ...l, amount: 350 }));

    expect(amounts(along(up.shares, raised, [4]).lines)).toEqual([
      [500, true],
      [100, false],
    ]);
    expect(along(up.shares, raised, [4, 6]).lines).toEqual(raised);
  });

  it("a ticked line whose amount was removed doesn't keep a new line from being asked for", () => {
    const up = follow([share()], [line({ isDone: true })], 8);
    const removed = up.lines.map((l) => (l.isDone ? { ...l, amount: null } : l));

    for (const [path, amount] of [
      [[6], 250],
      [[4, 6], 250],
      [[4, 8], 500],
    ] as const) {
      expect(amounts(along(up.shares, removed, path).lines)).toEqual([
        [null, true],
        [amount, false],
      ]);
    }
  });

  it("what a line cut by hand can't give comes off the food's other line", () => {
    const shares = [share(), share({ id: "s2", groceryId: "market" })];
    const lines = [line(), line({ id: "market", amount: 100 })];

    for (const path of [[2], [3, 2], [1, 2]]) {
      expect(openTotal(along(shares, lines, path).lines)).toBe(100);
    }
  });

  it("a shared line cut by hand records only what it was changed by", () => {
    const cut = line({ amount: 200, shared: true });
    const down = follow([share()], [cut], 2);

    expect(down.lines).toEqual([cut]);
    expect(down.shares).toEqual([share()]);
    expect(amounts(follow(down.shares, down.lines, 4).lines)).toEqual([[200, false]]);
    // The cut it could not take at 2 it can at 3: 125 g off, as going from 4 to 3 does.
    expect(amounts(follow(down.shares, down.lines, 3).lines)).toEqual([[75, false]]);
    expect(amounts(follow([share()], [cut], 3).lines)).toEqual([[75, false]]);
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

  it("a rise after a drop goes back to the extra it came off", () => {
    const up = follow([share()], [line({ isDone: true })], 6);
    const reopened = up.lines.map((l) => ({ ...l, isDone: false }));
    const down = follow(up.shares, reopened, 5);

    expect(follow(down.shares, down.lines, 6).lines).toEqual(reopened);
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
  });

  it("a line whose amount was removed by hand is left alone, and so is its share", () => {
    const salt = share({ amount: 2, unit: null });

    for (const servings of [2, 8]) {
      const left = follow([salt], [line({ amount: null })], servings);

      expect(left.lines).toEqual([line({ amount: null })]);
      expect(left.shares).toEqual([salt]);
    }
    // Ticked, it is bought: the 2 it held.
    expect(followServings([salt], [line({ amount: null, isDone: true })], 8).added).toMatchObject([
      { amount: 2 },
    ]);
    // Written back, or ticked with it, it holds the 2 it did: nothing is due at 4, 2 more at 8.
    expect(follow([salt], [line({ amount: 2 })], 4).lines).toEqual([line({ amount: 2 })]);
    expect(amounts(follow([salt], [line({ amount: 2 })], 8).lines)).toEqual([[4, false]]);
    expect(followServings([salt], [line({ amount: 2, isDone: true })], 4).added).toEqual([]);
    expect(followServings([salt], [line({ amount: null })], 0).gone).toEqual(["mince"]);
  });

  it("an extra is like the add whose line is still on the list", () => {
    const shares = [share({ groceryId: "cleared" }), share({ id: "s2" })];

    expect(followServings(shares, [line({ isDone: true })], 6).added).toMatchObject([
      { share: { id: "s2" }, amount: 500 },
    ]);
  });

  it("leaves a line alone rather than outgrow what a grocery can hold", () => {
    expect(followServings([share()], [line()], 2_000_000_000).changed).toEqual([]);
  });

  it("any way to a number of servings gives the same groceries as going straight there, also after hand edits", () => {
    const servingsToTry = [1, 2, 3, 4, 6, 8, 12];

    for (let seed = 1; seed <= 300; seed += 1) {
      const random = seeded(seed);
      const pick = <T>(from: readonly T[]) => from[Math.floor(random() * from.length)]!;
      const steps: string[] = [];
      let state: Pick<ReturnType<typeof follow>, "shares" | "lines"> = { shares: [], lines: [] };
      let at = 4;
      let byHand = false;
      // A shared line cut by hand keeps its amount rather than go, which the rule has no sum for.
      let sharedCut = false;

      for (let step = 0; step < 12; step += 1) {
        const { shares, lines } = state;
        const target = pick(lines);
        const action = pick(["serve", "serve", "add", "tick", "untick", "delete", "edit"]);

        if (action === "serve") {
          at = pick(servingsToTry);
          state = follow(shares, lines, at);
        } else if (action === "add") {
          state = addTo(state, 120 * pick([1, 2, 5]), at, `add-${step}`, random() < 0.7);
        } else if (target && action === "edit") {
          // Up or down, or its amount removed.
          const amount = pick([null, 0.2, 0.6, 1.4, 3]);

          byHand = true;
          sharedCut ||= target.shared;
          state = {
            shares,
            lines: lines.map((l) =>
              l === target ? { ...l, amount: amount && Math.round((l.amount ?? 120) * amount) } : l
            ),
          };
        } else if (target && action !== "delete") {
          const isDone = action === "tick";

          state = { shares, lines: lines.map((l) => (l === target ? { ...l, isDone } : l)) };
        } else if (target) {
          const left = lines.filter((l) => l !== target);

          // Deleted open it ends the food: what is left on the other lines is no meal's.
          state = target.isDone
            ? { shares, lines: left }
            : { shares: [], lines: left.map((l) => ({ ...l, shared: true })) };
        }
        steps.push(`${action} ${target?.id ?? ""} @${at}`);

        for (const to of servingsToTry) {
          const straight = follow(state.shares, state.lines, to);

          for (const through of servingsToTry) {
            const half = follow(state.shares, state.lines, through);
            const there = follow(half.shares, half.lines, to);
            const why = `seed ${seed}: ${steps.join(", ")}; to ${to} through ${through}`;

            expect(openTotal(there.lines), why).toBeCloseTo(openTotal(straight.lines), 2);
            if (!sharedCut) {
              expect(openTotal(there.lines), why).toBeCloseTo(expectedOpen(state, to), 2);
            }
            expect(ticked(there.lines), why).toEqual(ticked(state.lines));
            if (byHand) continue;
            // A line that needed nothing on the way is gone, and what it had is on another.
            if (half.shares.some((s, i) => s.held === 0 && state.shares[i]?.held !== 0)) continue;
            expect(amounts(there.lines), why).toEqual(amounts(straight.lines));
          }
        }
      }
    }
    // Two hundred thousand checks: a second and a half alone, past the default 5 s on a busy machine.
  }, 30_000);
});

import { describe, expect, it } from "vitest";

import type { FollowedLine, MealShare } from "../../src/lib/meal-groceries";
import { followServings, shareOutCut } from "../../src/lib/meal-groceries";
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
    cut: 0,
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

/** A member's edit of a line's number, which a cut below the meals' parts changes too. */
function edit<S extends MealShare>(
  { shares, lines }: { shares: S[]; lines: FollowedLine[] },
  amount: number,
  id = "mince"
) {
  const cuts = shareOutCut(
    shares.filter((s) => s.groceryId === id),
    amount
  );

  return {
    shares: shares.map((s) => ({ ...s, ...cuts.get(s.id) })),
    lines: lines.map((l) => (l.id === id ? { ...l, amount } : l)),
  };
}

/** A share of one of several meals; a line's `shared` says here that a part of it is no meal's. */
type OfMeal = MealShare & { meal: number };
interface Plan {
  shares: OfMeal[];
  lines: FollowedLine[];
}

/** One of several meals at `servings`, as the repository hands it to the rule. */
function serve({ shares, lines }: Plan, meal: number, servings: number): Plan {
  const others = shares.filter((s) => s.meal !== meal);
  const next = follow(
    shares.filter((s) => s.meal === meal),
    lines.map((l) => ({
      ...l,
      shared: l.shared || others.some((s) => s.groceryId === l.id && s.held !== 0),
    })),
    servings
  );

  return {
    shares: [...others, ...next.shares.map((s) => ({ ...s, meal }))],
    lines: next.lines.map((l) => ({
      ...l,
      shared: lines.find(({ id }) => id === l.id)?.shared ?? false,
    })),
  };
}

/** An add for a meal: on an open line where it merges into one, else on a line of its own. */
function addTo(
  { shares, lines }: Plan,
  meal: number,
  amount: number,
  at: number,
  id: string,
  merge: boolean
): Plan {
  const into = merge ? lines.find(({ isDone }) => !isDone) : undefined;

  return {
    shares: [
      ...shares,
      { ...share({ id, groceryId: into?.id ?? id, amount, servings: at }), meal },
    ],
    lines: into
      ? lines.map((l) => (l === into ? { ...l, amount: (l.amount ?? 1) + amount } : l))
      : [...lines, line({ id, amount })],
  };
}

/** Its food ended for every meal on the line `id`: what the lines hold for those is no meal's. */
function endFood({ shares, lines }: Plan, id: string): Plan {
  const meals = new Set(shares.flatMap((s) => (s.groceryId === id ? [s.meal] : [])));
  const live = shares.filter((s) => !meals.has(s.meal));

  return {
    shares: live,
    lines: lines.map((l) => ({
      ...l,
      shared:
        l.shared ||
        !live.some((s) => s.groceryId === l.id) ||
        shares.some((s) => meals.has(s.meal) && s.groceryId === l.id && s.held !== 0),
    })),
  };
}

/** The line `id` unticked: each meal on it is brought to its servings of now. */
const settle = (state: Plan, id: string, at: readonly number[]) =>
  [...new Set(state.shares.flatMap((s) => (s.groceryId === id ? [s.meal] : [])))].reduce(
    (now, meal) => serve(now, meal, at[meal]!),
    state
  );

const total = <T>(of: readonly T[], amount: (one: T) => number) =>
  of.reduce((sum, one) => sum + amount(one), 0);
/** What a line holds that no meal put there. */
const ownPart = ({ shares }: Plan, l: FollowedLine) =>
  (l.amount ?? 1) -
  total(
    shares.filter((s) => s.groceryId === l.id),
    (s) => Math.round(s.held * 1000) / 1000
  );

/** What the open lines come to with the meal at `servings`, worked out from the rule rather than by
 * following: everyone else's part, and what the meal needs less what it has and what was cut. */
function expectedOpen({ shares, lines }: Plan, meal: number, servings: number) {
  const open = new Set(lines.flatMap(({ id, isDone }) => (isDone ? [] : [id])));
  const own = shares.filter((s) => s.meal === meal);
  const held = (onOpen: boolean) =>
    total(
      own.filter((s) => open.has(s.groceryId!) === onOpen),
      (s) => s.held
    );
  const wanted = total(own, (s) => (s.amount! * servings) / s.servings);

  return (
    openTotal(lines) - held(true) + Math.max(0, wanted - held(false) - total(own, (s) => s.cut))
  );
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

  it("a line cut by hand below the difference goes, and a rise asks for the need less the cut", () => {
    const at4 = { shares: [share({ amount: 400 })], lines: [line({ amount: 400 })] };
    const cut = edit(at4, 150);
    const down = along(cut.shares, cut.lines, [2]);

    expect(down.lines).toEqual([]);
    // 300 g for 3, less the 250 g cut by hand, as going straight from 4 to 3 gives.
    expect(amounts(along(down.shares, down.lines, [3]).lines)).toEqual([[50, false]]);
    const less = edit(at4, 260);

    expect(amounts(along(less.shares, less.lines, [2]).lines)).toEqual([[60, false]]);
  });

  it("a line cut by hand that went counts for nothing, whatever way servings go", () => {
    const cut = edit({ shares: [share()], lines: [line()] }, 100);

    for (const [path, lines] of [
      [[2], []],
      [[1, 2], []],
      [[8], [[600, false]]],
      [[1, 8], [[600, false]]],
    ] as const) {
      expect(amounts(along(cut.shares, cut.lines, path).lines)).toEqual(lines);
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

  it("what a line cut by hand can't give comes off the food's other line", () => {
    const shares = [share(), share({ id: "s2", groceryId: "market" })];
    const cut = edit({ shares, lines: [line(), line({ id: "market" })] }, 100, "market");

    for (const path of [[2], [3, 2], [1, 2]]) {
      expect(openTotal(along(cut.shares, cut.lines, path).lines)).toBe(100);
    }
  });

  it("a cut of a line two meals share comes off both, and each follows from its own part", () => {
    const both: Plan = {
      shares: [
        { ...share(), meal: 1 },
        { ...share({ id: "s2" }), meal: 2 },
      ],
      lines: [line({ amount: 1000 })],
    };
    const cut = edit(both, 200);

    expect(cut.shares).toMatchObject([
      { held: 100, cut: 400 },
      { held: 100, cut: 400 },
    ]);
    for (const [path, amount] of [
      [[2], 100],
      [[6, 2], 100],
      [[2, 3], 100],
      [[2, 4], 200],
      [[6], 450],
      [[2, 6], 450],
      [[0], 100],
    ] as const) {
      const there = path.reduce<Plan>((state, servings) => serve(state, 1, servings), cut);

      expect(amounts(there.lines), String(path)).toEqual([[amount, false]]);
    }
  });

  it("a shared line cut to one meal's part and less goes with the other's, never to nothing", () => {
    // The member's own 100 g went first, then 400 g of the meal's 500 g.
    const cut = edit({ shares: [share()], lines: [line({ amount: 600, shared: true })] }, 100);

    expect(followServings(cut.shares, cut.lines, 0)).toMatchObject({
      changed: [],
      gone: ["mince"],
    });
  });

  it("shares a cut out to the last gram, and a raise after it is the member's own", () => {
    const shares = ["s1", "s2", "s3"].map((id) => share({ id, amount: 100 }));
    const cut = edit({ shares, lines: [line({ amount: 300 })] }, 100);

    expect(cut.shares.map(({ held }) => held)).toEqual([33.333, 33.334, 33.333]);
    expect(edit(cut, 250).shares).toEqual(cut.shares);
    expect(edit(cut, 0).shares).toMatchObject(shares.map(() => ({ held: 0, cut: 100 })));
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
      let state: Plan = { shares: [], lines: [] };
      const at = [4, 4];
      // More bought than the meal needed, then added again: the next servings change settles it.
      const overBought = [false, false];

      for (let step = 0; step < 12; step += 1) {
        const { shares, lines } = state;
        const action = pick([
          ...["serve", "serve", "add", "add", "add", "own", "edit", "edit", "edit"],
          ...["tick", "tick", "untick", "untick", "delete"],
        ]);
        const target = pick(action === "untick" ? ticked(lines) : lines);
        // An untick is checked for a meal on its line.
        const onLine = shares.filter((s) => action === "untick" && s.groceryId === target?.id);
        const meal = pick(onLine)?.meal ?? pick([0, 1]);

        if (action === "serve") {
          at[meal] = pick(servingsToTry);
          state = serve(state, meal, at[meal]);
        } else if (action === "add") {
          const amount = 120 * pick([1, 2, 5]);

          state = addTo(state, meal, amount, at[meal]!, `add-${step}`, random() < 0.7);
        } else if (target && action === "own" && !target.isDone) {
          // Added from a recipe page, for no meal.
          state = {
            shares,
            lines: lines.map((l) =>
              l === target ? { ...l, amount: (l.amount ?? 1) + 60, shared: true } : l
            ),
          };
        } else if (target && action === "edit") {
          // Up or down, or its amount removed.
          const by = pick([0.2, 0.4, 0.6, 0.8, 1.4, 3, random() < 0.3 ? null : 0.5]);

          state = by
            ? edit(state, Math.ceil((target.amount ?? 120) * by), target.id)
            : endFood(
                { shares, lines: lines.map((l) => (l === target ? { ...l, amount: null } : l)) },
                target.id
              );
        } else if (target && (action === "tick" || action === "untick")) {
          const isDone = action === "tick";

          state = { shares, lines: lines.map((l) => (l === target ? { ...l, isDone } : l)) };
          if (!isDone) state = settle(state, target.id, at);
        } else if (target && action === "delete") {
          const left = target.isDone ? state : endFood(state, target.id);

          state = { ...left, lines: left.lines.filter(({ id }) => id !== target.id) };
        }
        steps.push(`${action} ${target?.id ?? ""} @${at[meal]}`);

        const own = state.shares.filter((s) => s.meal === meal);
        if (action === "serve") overBought[meal] = false;
        if (action === "add") {
          overBought[meal] ||=
            Math.abs(expectedOpen(state, meal, at[meal]!) - openTotal(state.lines)) > 0.01;
        }
        const inStep = !overBought[meal];

        for (const to of [0, ...servingsToTry]) {
          const straight = serve(state, meal, to);
          const why = `seed ${seed}: ${steps.join(", ")}; meal ${meal} to ${to}`;

          expect(ticked(straight.lines), why).toEqual(ticked(state.lines));
          for (const l of state.lines) {
            const after = straight.lines.find(({ id }) => id === l.id);
            const others = state.shares.some(
              (s) => s.meal !== meal && s.groceryId === l.id && s.held !== 0
            );

            if (after) {
              expect(after.amount ?? 1, why).toBeGreaterThan(0);
              // What a deleted meal had is off the line, though its shares are still here.
              const now =
                to === 0 ? { shares: straight.shares.filter((s) => s.meal !== meal) } : straight;

              if (!l.isDone && l.amount !== null) {
                expect(ownPart({ ...straight, ...now }, after), why).toBeCloseTo(
                  ownPart(state, l),
                  2
                );
              }
              if (inStep && to >= at[meal]!)
                expect(after.amount ?? 1, why).toBeGreaterThanOrEqual(l.amount ?? 1);
              if (inStep && to <= at[meal]!)
                expect(after.amount ?? 1, why).toBeLessThanOrEqual(l.amount ?? 1);
            } else {
              expect(others, why).toBe(false);
              expect(inStep && to >= at[meal]!, why).toBe(false);
              if (to > 0 || l.shared) expect(ownPart(state, l), why).toBeCloseTo(0, 2);
            }
          }
          if (to === 0) continue;
          if (inStep && to <= at[meal]!)
            expect(straight.lines.length, why).toBeLessThanOrEqual(state.lines.length);
          expect(openTotal(straight.lines), why).toBeCloseTo(expectedOpen(state, meal, to), 2);

          for (const through of servingsToTry) {
            const half = serve(state, meal, through);
            const there = serve(half, meal, to);
            const route = `${why} through ${through}`;

            expect(openTotal(there.lines), route).toBeCloseTo(openTotal(straight.lines), 2);
            // A line that needed nothing on the way is gone, and what it had is on another.
            if (
              own.some((s) => s.held !== 0 && half.shares.find(({ id }) => id === s.id)!.held === 0)
            )
              continue;
            expect(amounts(there.lines), route).toEqual(amounts(straight.lines));
          }
        }
      }
    }
    // Two hundred thousand checks: some seconds alone, past the default 5 s on a busy machine.
  }, 30_000);
});

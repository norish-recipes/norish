# Groceries that follow the planned meals

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-25. Target Version: 0.29.0. The vocabulary is CONTEXT.md's **Planned Meal**, **Grocery**, **Archived Grocery**, **Pantry** and **Completions**. How it looks is settled on the canvas: https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00). Everything covers web and iPhone.

Community reports: [#753](https://github.com/norish-recipes/norish/issues/753), [D#577](https://github.com/norish-recipes/norish/discussions/577), [#833](https://github.com/norish-recipes/norish/issues/833), [#820](https://github.com/norish-recipes/norish/issues/820), [#667](https://github.com/norish-recipes/norish/issues/667).

**Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

## Problem Statement

People plan a week first and shop for it afterwards. Norish adds groceries one recipe at a time, so a planned week means opening every meal. A Planned Meal has no servings of its own, so four guests on Monday can't be planned without changing the recipe. Once the groceries are on the list they know nothing of the plan: a dropped meal is still bought.

## Solution

**Add planned meals.** One panel, opened from Groceries and from the calendar.

- It covers today and the next 6 days. The number of days can be changed and is remembered on that device.
- It lists those meals, all ticked. A meal whose groceries were added before shows as added and unticked; ticking it adds them again.
- A meal's servings can be changed here, which changes the Planned Meal.
- Ingredients are adjusted in two views of the same choice. **By meal** opens a meal to its ingredients, with In your pantry as its own section. **By groceries** shows one combined list, where unticking milk leaves it out for every meal that uses it.
- Foods in the Pantry are shown apart, as when adding one recipe, with what is needed beside what is at home. Enough at home, or a Pantry food without an amount: unticked. Less than needed: ticked at the full amount needed, never lowered to the difference.
- Add shows "Groceries added" with Undo, which takes the added lines and their shares back off. A changed servings stays.

**Servings per Planned Meal.** They start at the recipe's, are set while planning or later, and never change the recipe. Opening the recipe from the calendar shows it at those servings.

**Groceries follow the meal**, without asking, when they were added from this panel, after planning, or from the Planned Meal itself.

| Change                                  | What happens to the groceries                                           |
| --------------------------------------- | ----------------------------------------------------------------------- |
| Servings 4 to 6, 500 g open             | 750 g                                                                   |
| The same, changed by hand to 600 g      | 850 g: only the difference is applied                                   |
| The same, 500 g ticked off              | The ticked line stays, a new open line asks for 250 g                   |
| Servings lowered                        | Open lines go down, ticked lines never change                           |
| A line deleted, or left out when adding | Stays off                                                               |
| Meal deleted                            | Its share comes off open lines; a line that was only for this meal goes |
| Meal moved to another day               | Nothing                                                                 |
| Recipe edited later                     | Nothing                                                                 |

Groceries added from a recipe page or a Library card follow nothing.

**Smaller improvements to Groceries**

- **Your usuals:** Add with an empty field offers up to 20 foods the household often writes down and that aren't on the list, in a scrolling row that opens to a list of all of them. One tap adds one.
- **Several at once:** foods typed or pasted with commas or line breaks fill the "to add" list that speaking uses, to be checked before Add. A single grocery still adds straight away.
- **Units add up:** 1 tablespoon and 3 teaspoons of oil show as 2 tablespoons. Volumes add up with volumes, weights with weights, never one with the other. The lines keep their own units.
- **Undo** for a few seconds after clearing groceries, on the device that cleared them, in place of today's confirmation. Not after deleting a single line.
- **A new toast** for the whole app, web and iPhone: a short title and at most one action (ticket 01).
- **Keep the screen on** while shopping, as on a recipe.

## Implementation Decisions

- **Servings** are a nullable column on `planned_items`; null reads as the recipe's servings. Notes never have any.
- **A meal's share is its own record**, not a column on `groceries`: an add merges the same recipe planned twice into one line, so one line can hold several meals' shares. A record keeps the Planned Meal, the grocery's id, the food as written, its unit, and the amount at the servings it was added at. A share at other servings is always worked out from those two, so going from 4 to 3 and back to 4 gives 500 g again.
- **The record outlives its line.** A deleted open line leaves a share that is never written again (it stays off). From then on that food no longer follows that meal: its other lines for the meal stay as they are, and adding the meal again starts fresh. Renaming a line, changing its unit or removing its amount ends the food for that meal the same way; changing the number does not. A ticked line that is deleted or cleared leaves a share that counts as bought. It goes with its Planned Meal.
- **Each meal's part of a line is its own number.** A line cut by hand below what its meals put there has that cut shared out over those meals once, so the same servings always give the same amounts by any route, a raise never lowers a line and a lowering never raises one.
- **One function works out the change**: the meal's total at the new servings, less what is already ticked or bought, is what its open lines should hold, and each line changes by the difference with what they held. Editing servings and deleting a meal both call it.
- **It runs on the server**, in the transaction that writes the calendar change and under the grocery list's lock, and publishes the grocery events that exist today. It changes `amount`, never `purchaseAmount` (ADR-0030).
- A changed line gets a new version, so a tick queued offline on it loses, as with any concurrent edit (ADR-0004).
- **The panel reuses** the foods, scaling and Pantry split that adding one recipe uses (`useRecipeFoodsToBuy`, `useLinesToBuy`), and plans are read with the calendar's range query.
- **Unit totals** use the fixed table in `packages/shared/src/lib/units.ts`. Units outside its mass and volume families group as they do now.
- No AI anywhere in this. Queries use the Drizzle builder, in repositories.

## Testing Decisions

1. **Shared units:** the table above on the share function, rounding there and back, a line two meals share, unit totals, and the reading of several foods.
2. **Database and API tests:** servings and deletes against open, ticked, cleared, hand-edited and deleted lines; two changes at once; another household's meal refused.
3. **Web E2E:** plan a week, add it, change servings, delete a meal, clear and undo.
4. **iPhone:** Maestro flows for the panel and for changing servings.

## Decided while writing, for Mike to veto

- Meals planned before this release follow the recipe's servings until someone sets their own.
- Groceries ticked off and then cleared still count as bought: at 6 servings the list asks only for the extra.
- Renaming a grocery, or changing its unit, stops it following its meal.
- Deleting the recipe itself, or the clean-up of old plans, leaves the groceries alone. Only deleting the meal takes them off.
- In By groceries, a food several meals use is ticked as one, and opens to its lines to change an amount per meal.
- The panel covers 1 to 14 days. Earlier days, notes and meals on another household's shared plan are left out.
- The total uses the largest of the units on the lines that gives a whole, half or quarter number, else the largest that gives at least 1.
- "Keep the screen on" for Groceries is remembered on the device.

## Out of Scope

- Putting bought groceries in the Pantry, and sharing the list as text.
- Picking a start date for the panel.
- Lowering a food's amount because of the amount in the Pantry.
- Adding up a weight and a volume, or a count and a measure.
- Meals assigned to a person, an undated queue of meals, and reusable menus (#830, #557, #715).

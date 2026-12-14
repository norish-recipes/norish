# Pantry expiry dates and amounts

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-10 and checked against the code on 2026-12-13. Target Version: 0.29.0. The vocabulary is CONTEXT.md's **Pantry**, **Pantry Ingredient** and **Expiry Date**; the shape is ADR-0036. How it looks is not settled: ticket 01 is the design canvas, and the two app tickets wait for Mike's picks. The tickets are in `issues/`.

**Design:** https://claude.ai/artifact/TLFCWpj8W5VrHVjrvsiLok. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

## Problem Statement

The Pantry only says "we keep this". It can't say there are two loaves, that one goes off on Friday, or that the milk is finished. So food expires unseen, and a food that ran out still counts as in the pantry when a recipe is added to the groceries. The page was drawn for a list of names and has no room for any of this.

## Solution

**Entries.** A food can be in the Pantry several times, one entry per amount and date. Amount, unit and Expiry Date are each optional. An entry with none of them means what every entry means today.

**States.**

- **Expired:** from the day after its date. The entry stays, marked, until someone throws it away. It doesn't count for recipes.
- **Run out:** a food's last entry was used up or thrown away. The food stays, greyed, with the amount it last had, and offers **Add to groceries** and **Restock**. It doesn't count for recipes.
- **Remove from pantry:** the household no longer keeps the food. All its entries go.

Nothing counts down when you cook, and ticking a grocery off doesn't restock anything.

**Adding.** One text field, with amount, unit and date below it. "2 kg flour 18-12-2026" fills them in as you type, and each can be changed by hand.

**Order of the list.**

1. Run-out foods, A–Z.
2. Foods with a dated entry, by their soonest date, so expired ones lead. A food's entries stay together: dated ones soonest first, then undated.
3. Foods with no dated entry, A–Z.

**Recipes.**

- The **Ingredients at home** filter, in the Library and in a cookbook, puts recipes that use up expiring food first. Each line whose food expires within a week scores 7 minus the days left (today 7, tomorrow 6, in six days 1). Recipes go by total score, then by the share of their lines at home, as now.
- When a recipe is added to the groceries, the lines under "In your pantry" show the amounts and dates you have. Expired and run-out foods are among the lines to buy, ticked like any other.

**Notifications, iPhone only.** At 09:00 the day before something expires: "Bread and milk expire tomorrow". They cover the household's whole Pantry, so entries added on the web or before the app was installed count too.

## User Stories

1. As a household member, I want to see what goes off soon, so that I use it first.
2. As a household member, I want to type "5 breads 18-12-2026" and be done.
3. As a cook, I want recipes that use up what is about to expire at the top.
4. As a shopper, I want a food that ran out on the list in one press, with the amount I usually have.
5. As a phone user, I want a reminder the day before, even for food a housemate added on the web.
6. As someone who keeps a plain list of staples, I want nothing to change.

## Implementation Decisions

**One table, more columns.** `pantry_ingredients` gains a nullable amount and unit, shaped as a Grocery's, a nullable expiry as a calendar date, and whether the entry has run out. The one-row-per-food constraint goes. Existing rows keep their ids and become entries with no amount and no date.

**One folding rule, written once** in `@norish/shared/lib/pantry` and used by the server's writes and the optimistic client alike:

- Entries with the same food, date and unit are one entry. Two known amounts add up; one known amount wins over an unknown one.
- An add with no amount and no date of a food that already has an entry neither expired nor run out changes nothing, as today.
- A food has either entries or one run-out entry, never both. Adding to a run-out food restocks it as a new entry, under the id of the add, and the run-out one goes: a change to a restock not synced yet then finds that restock or nothing.
- Using up an entry removes it, or turns it into the run-out entry when it was the food's last. Throwing away an expired one is the same action under another name.

**Moves must not lose entries.** Today four paths drop a Pantry row when the target already has the food: `repointKeyed` in `ingredient-relocation.ts` (merging foods, moving a spelling), splitting a food there, `household-merge.ts` (`ONE_PER_FOOD`) and `setPantryIngredientFood` in `upgrades.ts`. They all switch to the folding rule.

**Three questions, not one.** `pantryIngredientFor` answers two things today and has to be pulled apart:

- _In the pantry_: an entry neither expired nor run out, of the food or a kind of it. Add to groceries and the Library filter ask this.
- _Kept_: the food is in the Pantry in any state. "From your recipes" and the catalogue matches ask this, so a run-out food isn't offered as new. `coveredCte` feeds both the filter and the suggestions, so it needs both readings.
- _In groceries_: unchanged, and it applies to expired and run-out foods too.

**The reader's date.** Expired and "days left" follow the reader's calendar. The client uses `useToday`. A list query with the filter on carries the reader's date, and the server-seeded first page uses the date the server reads from their time zone, so both key the same query.

**API.** On the Pantry's own router: `add` takes optional amount, unit and date; new procedures edit an entry, use one up, and remove a food. An edit carries the version it saw and a stale one is refused (ADR-0004). A food's panel saves everything changed in it in one procedure that applies all of it or none: each changed entry carries the version it was first changed at, and one stale entry refuses the whole save. All of it is optimistic and goes through the outbox. `addFood` answers the entries as stored (`add` still answers an id, for the 0.28 app). Realtime gains an update event, merged by id and version; an event carries the ids its entry replaced. Any member may do any of it. No REST endpoint.

**Reading the text.** Amount, unit and name come from `parseGroceryLine` in `ingredient-line.ts`. Before that, a full numeric date in the order the reader's locale writes one is taken off the end (Dutch `18-12-2026`, US English `12/18/2026`; `-`, `/` and `.` all separate). Anything else, "18-12", "friday" or a date that doesn't exist, stays in the name, where the reader sees it. The catalogue is searched on the name that is left, not on the whole text. A text naming several foods gives each the amount and date. In the Pantry's field a comma separates foods as "and" does ("2 bread, milk 18-12-2026" is two foods); in a recipe or grocery line a comma still starts the preparation.

**Notifications** are local ones, planned the way `timer-notifications.ts` plans a timer's: from the synced Pantry, one per day that has something expiring, named so a sync can tell them from a timer's.

- They are planned again whenever the Pantry, the language, the switch or the permission changes, and when the app comes to the foreground. Signing out cancels them.
- The nearest 30 days with something expiring are planned, which leaves room for timers under iOS's limit of 64.
- An entry whose 09:00 has already passed gets none.
- A tap opens the Pantry.
- The switch is a Device Preference, on by default, shown only in the app. iOS is asked once, on the first launch that finds an unexpired dated entry or when a dated entry is first saved on the phone. The permission is the one timers use, so someone who already answered isn't asked again.

## Testing Decisions

1. **Shared unit tests:** the folding rule, the three questions, the list order, the date reading per locale, the notification plan.
2. **Repository tests** against Postgres: two adds at once, every move in "Moves must not lose entries", the filter's order.
3. **Web E2E** in `pantry.e2e.ts` and `offline.e2e.ts`: add with amount and date, expire, throw away, run out, add to groceries, restock, and the same offline.
4. **iPhone:** Maestro flows beside `pantry-*.yaml`, plus a look on the simulator and the unfolded Duo in light and dark.

## Decided while writing, for Mike to veto

These follow from the answers but nobody was asked:

- A run-out staple such as salt can be restocked with neither an amount nor a date.
- "2 bread" on top of a plain "bread" entry gives that entry the amount 2, instead of a second row.
- The cart button on a food that hasn't run out still adds the name only.
- Someone who adds food today that expires tomorrow, after 09:00, gets no notification for it.

## Out of Scope

- Each its own spec: barcode scanning (web and phone), a continuous voice button, reading sentences with on-device AI, comparing amounts with what a recipe needs, restocking from groceries.
- Notifications on the web, and any push service.
- Counting down what is cooked.

## Further Notes

- A phone that hasn't opened Norish since a housemate used something up can still announce it. Only a push service would fix that.

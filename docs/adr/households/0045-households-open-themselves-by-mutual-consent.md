# Households open themselves by mutual consent

ADR-0041 lets only the server administrator's Permission Policy carry anything across the household boundary. Households that cook for each other, such as grandparents and a grown-up child's family, want to follow each other's recipes and meal plan without the whole server seeing them. **A Household Share lets one household open its recipes, its meal plan, or both, to one other household, read-only, for a set time.** The sharing household's admin makes it, the receiving household's admin accepts it, and either side can end it. No server setting is involved.

The share is read-only all the way through. The receiving household can only look. To favourite, rate, plan or file a shared recipe in a cookbook, it saves its own copy, which never follows the original. Nothing the receiving household does can point at the sharing household's data, so ending a share leaves nothing behind to hide.

## Considered Options

- **A server switch for Household Shares.** Rejected. A share already needs both household admins to agree, and it is read-only. Share Links already reach readers outside a household without a switch.
- **A two-way link.** Rejected. One direction keeps the rule to "what you shared, they see". Two households that want both directions make two shares.
- **Sharing groceries.** Rejected. Shared ticking and adding raised questions about stores, aisles and the pantry, and no real use came up.
- **Letting the receiving household favourite, rate and plan the shared recipes directly**, hidden again when the share ends, the way a narrowing policy hides references. Rejected. That leaves rows pointing across the boundary that come and go with the share. A copy is one click and keeps each household's data its own.

## Consequences

- A share is between households, not people. Whoever is a member on either side at the time is covered. A household merged into another loses the shares it gave or received.
- A share carries only what the sharing household owns, never what is shared with it, so a recipe is never passed on to a third household.
- The meal plan, which ADR-0041 kept inside the household whatever the policy, now leaves it only through a share.
- Under the Everyone policy a recipe share adds nothing, so only meal-plan shares are offered there.

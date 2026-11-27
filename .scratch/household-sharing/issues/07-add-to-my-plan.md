# 07: Add to my plan

**What to build:** "Add to my plan" on a planned recipe's Share Link. It plans the recipe on the same day and slot in the reader's plan. See the spec, "Saving from a Share Link".

**Blocked by:** 05, 06

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [ ] Under the Everyone policy it plans the original recipe. Otherwise it saves a copy first, through ticket 06's save and reuse.
- [ ] The new planned item remembers which planned item it came from (ticket 10 shows the two as one entry).
- [ ] Web and mobile.
- [ ] **E2E:** a second household adds a shared planned recipe and finds it on that day and slot.

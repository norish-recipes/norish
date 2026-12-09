# 07: Modernised sections on web

**What to build:** the web desktop and phone sections and the pinned top, as picked in ticket 01. Nutrition comes first.

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [ ] Each section matches its picked direction on desktop and phone. The look changes and the content stays the same.
- [ ] Cook mode follows: `cooking-ingredients-view.tsx` uses the picked ingredient rows, and `cooking-step-view.tsx` lists each step's Step Ingredients as the page does.
- [ ] The canvas is indicative: sizes, spacing, type and colours come from the app's own components and tokens wherever they differ.
- [ ] The skeletons follow the new shapes.
- [ ] **Tests:** the existing card tests (`nutrition-card.test.tsx`, `provenance-card.test.tsx` and the others) follow.

## Comments

# 03: Web recipe page follows the Section Order

**What to build:** the web desktop and phone recipe pages, and their skeletons, render from ticket 02's function. See the spec, "Rules that change on the page".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] `recipe-page-desktop.tsx` draws the summary and the image pinned, then each column in the reader's order. `recipe-page-mobile.tsx` draws one list.
- [ ] Rating is its own section, out of the steps card. Source is its own section on desktop. The web phone cooking-time card is gone.
- [ ] A section with nothing to show isn't drawn.
- [ ] Both skeletons follow the reader's Section Order.
- [ ] Shared links (`app/share/[token]`) show the default order.
- [ ] **Tests:** the web component cases from "Testing Decisions" 3, and the existing recipe-page tests follow.

## Comments

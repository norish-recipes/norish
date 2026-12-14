# 09: Docs and release note

**What to build:** the docs and the 0.29.0 release note for all of it. See `docs/agents/feature-docs.md`.

**Blocked by:** 06, 07, 08

**Status:** done

- [x] The Pantry section of `apps/docs/docs/groceries/shopping.md`: amounts and dates, expired and run out, Ingredients at home, notifications. Short, with English examples.
- [x] A section in `apps/docs/docs/release-notes/0.29.0.md`.
- [x] Pantry screenshots retaken where the old design shows, the docs and the landing page included. iPhone ones come from the real app.
- [x] `pnpm format` and `pnpm build` pass in `apps/docs`.

## Comments

- 2026-12-14 (docs written): the Pantry section covers adding by text or fields, several foods at once, Used, Thrown away, Restock, the cart button, Ingredients at home and the iPhone reminder. All six pictures are placed.
- The 0.29.0 page has a feature section and one upgrade line: update the iPhone app to see amounts and dates.
- Written from the code: only a run-out food goes on the groceries with its last amount (others go by name), and the reminder's switch is on by default, so the page says to allow notifications first.
- Left out: how equal entries fold, the 30-day notification plan, and that a reminder can be out of date on a phone that has not opened Norish. The third checkbox is not part of this.
- Gatekeeper, 2026-12-14: the six docs pictures and the landing's `pantry-mobile` set were retaken in `c52592dc5` (web by Playwright, iPhone from the real app on the simulator). The prose was written by Claude (Opus), not Terra: OpenAI is Astra only, and Astra reviews only. Astra checked every claim against the code: four corrected in `e60c40ec3` (which Remove, what the filter leaves out, when reminders are planned, the upgrade line). `pnpm format` and `pnpm build` in `apps/docs` exit 0 on that text.
- Left as taken: an amount of exactly 1 reads "1l" or "1kg" in the pictures, as everywhere in the app; the lock-screen picture reads "Thu 14 Dec".

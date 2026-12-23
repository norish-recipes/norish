# 01: Design canvas

**What to build:** a design canvas, made with Mike, that settles the photo, speaking and AI settings before they are built.

**Blocked by:** none

**Status:** done

**Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order. Put this on the canvas as a note too.

- [x] Starts from today's screens: web desktop and phone from the web panel, iPhone boards from the native kit (see the Comments of `.scratch/pantry-scan-voice/issues/01-canvas.md`).
- [x] **Photo:** the shutter and photo button in the scanner; the photo being read; the finds in three versions (markers, tight boxes, cut-outs beside each row) with a find and its row pointing at each other; a second photo; nothing found; offline.
- [x] **Speaking:** live words, a phrase being read, rows settling, unused words, the language button, nothing heard, AI not available, a failed reading. On iPhone and web, where words come per phrase.
- [x] **Groceries:** the mic in Add groceries and its "to add" list, on both apps.
- [x] **Admin AI settings:** a new order for today's seven sections (AI, video, image generation, decision model, prompts, bulk enrichment, ingredient catalogue) plus transcription, drawn for a first setup and for a later change. Ask Mike what he finds hardest to set.
- [x] Mike's picks are written into Comments with the canvas link, and the tickets below are updated to them.

## Comments

**2026-12-23, round 1.** Canvas: https://claude.ai/artifact/Rhc2aKD8CmwNpsdQTmuCDj (pages Photo, Speaking, Groceries, AI settings; the "Not pixel perfect" note is on every page). Everything in the list above is drawn. No picks yet.

Mike's answers: AI settings order **A** (connections, what AI does, advanced). Hardest to set today: finding a setting, keys and providers, and what needs what turned on. More options asked for the finds and for the choices drawn without asking.

**2026-12-23, round 2.** Page "Round 2: options" holds six questions, answered with codes; my picks are 1C 2A 3A 4A 5A 6A:

1. Finds: 1A numbers, 1B boxes, 1C a piece of the photo in each row, 1D names on the photo, 1E list first, 1F a tapped row lights its find.
2. The button beside the field: 2A camera, 2B barcode, 2C one neutral icon, 2D two buttons.
3. The torch: 3A in the shutter's row, 3B top right as today.
4. Words while speaking: 4A grey then dark, 4B foods green, 4C foods marked, 4D read words make room.
5. The Store for spoken groceries: 5A one for the list, 5B one per row, 5C chosen after closing.
6. The language button: 6A under the mic, 6B in the status line, 6C under the title.

Order A was redrawn on the three hard points: each row names the settings inside it, a row that can't work yet says what it needs and its button goes there, and a connection says whose key it uses. Today transcription falls back to the AI provider's key even when the two providers differ; the canvas reuses a key only for the same provider. Mike: fine.

**2026-12-23, round 3.** Mike's picks, all drawn on the canvas:

1. Finds: **1B**, a tight box around each find, if doable. It is, with a catch: Gemini returns boxes as a trained feature, Claude's docs describe pixel coordinates, OpenAI's models are less exact, and local models vary. So a find without a usable place gets its row without a box, and an answer without usable places leaves the photo plain. Ticket 02 measures how tight they are.
2. The button beside the field: **2A**, a camera; a barcode where the server can't read photos.
3. The torch: **3A**, in the shutter's row.
4. Words while speaking: 4A and 4B mixed. Every word starts grey, the ones that became a food turn green (primary), the rest stay grey.
5. The Store for spoken groceries: **5B**, one per row.
6. The language button: none of the three. Of four new places (beside the mic, in the opening line, the used languages side by side, a row), Mike took the first.

Transcription reuses the AI provider's key only for the same provider.

**2026-12-23, final.** Mike settled the designs: 1B for the finds, and the language as a small round button beside the mic, showing its code ("EN") and opening the list of languages. The canvas now holds only the picked designs.

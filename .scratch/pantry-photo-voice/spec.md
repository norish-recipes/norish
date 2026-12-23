# Pantry: groceries from a photo, and speaking that works

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-23. Target Version: 0.29.0. Follows `.scratch/pantry-scan-voice/`, which built scanning and speaking. The vocabulary is CONTEXT.md's **Pantry**, **Grocery**, **On-device Model** and **AI Runtime**; the shape is ADR-0015 and ADR-0046. How it looks is settled on the canvas (ticket 01).

**Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

## Problem Statement

Putting a week's shopping in the Pantry still means scanning or naming every pack, and fresh food has no barcode. Speaking should be the fast way, but it reads natural speech badly, gives no sign of what it is doing, listens only in the app's language and exists only on the iPhone's Pantry.

What goes wrong in speaking today, run through the current code with a perfect answer from the model:

| Said                                      | Rows before the model answers            | After a correct answer         |
| ----------------------------------------- | ---------------------------------------- | ------------------------------ |
| "milk bread eggs cheese and two onions"   | "milk bread eggs cheese", 2 onions       | five foods                     |
| "ik heb nog wat melk en ook twee broden"  | "ik heb nog wat melk", "ook twee broden" | thrown away, the bad rows stay |
| "uh milk um and then bread and also eggs" | "uh milk um", "then bread", "also eggs"  | thrown away, the bad rows stay |

The model is asked only after a pause, and one word it can't place rejects its whole answer.

## Solution

**A photo of groceries** (Pantry, web and iPhone). The scanner's camera keeps reading barcodes and gets a shutter, and a button to pick an existing photo. The server's AI names what it sees, and each thing becomes a row on the "to add" list.

- A row holds the name, and an amount only where it can be counted ("3 onions") or read off the pack ("1 l"). Never an Expiry Date.
- Anything bought with the groceries counts, toilet paper included. Bags, plates and the table don't.
- The photo shows where each thing was found, and a find and its row point at each other. Each gets a tight box; a tap on a box or its row lights both. A thing the model can't place still gets its row, and a photo without usable places stays plain.
- Several photos in a row add to the same list. Nothing is saved until Add.
- The photo is read once and never stored.
- On the web, picking or taking a photo works over plain HTTP too, where the live scanner can't.

**Speaking** (Pantry and Groceries, web and iPhone).

- Words show while you talk on the iPhone, and per phrase on the web. A phrase being read looks unfinished until it is read.
- Rows appear once an AI has read them. The rough rows of the plain reading show only where no AI can read.
- The foods an AI finds are kept when other words are left over. Hesitations ("uh", "uhm", "eh") are dropped from the text and the rows. Words start grey, the ones that became a food turn green, and the rest stay grey.
- A language button starts at the app's language and remembers the last choice on that device. One talk is in one language.
- **Who reads a phrase:** the On-device Model where it is ready for that language, also while you are still talking; otherwise the server's AI where an administrator has AI on, at each pause; otherwise the plain reading. Only text goes to the server from an iPhone, never audio.
- **On the web** the audio of each phrase goes to the server's transcription, over HTTPS, in any browser that records. The mic shows once an administrator has set a transcription provider.
- **In Groceries** the same view opens from a mic in Add groceries and fills a "to add" list of names and amounts. No dates and no repeats; each row has its own Store, filled in from where that Grocery went before.

**Admin AI settings** are reordered so they are easier to set up, on the canvas. Transcription gets its own block, used by videos and speaking, and no longer needs video imports on. Existing settings carry over. It reuses the AI provider's key only for the same provider.

## Implementation Decisions

- **One reading of a phrase.** Every reader names foods only; code reads amounts and dates, as now (`checkSpokenFoods`). That check keeps each food it finds in the phrase and returns the words left over, instead of rejecting the answer.
- **Two new Prompts:** naming the foods in a phrase, and naming the groceries in a photo. Both go through the AI Runtime (ADR-0015, ADR-0016).
- **Photo amounts** come back as text and are read the way the Pantry's field reads typed text.
- **Audio** is one clip per phrase, cut in the browser at a pause, capped in size and length, converted as a video's audio is and deleted once transcribed. The chosen language is passed on where the provider takes one.
- **Photos** are made smaller before they are sent, and capped like an image import.
- **Transcription settings** become a server config block of their own. The video block is encrypted, so moving the saved settings is a startup step rather than SQL. The `TRANSCRIPTION_*` variables keep their names.
- **The "to add" list** stays one hook in `packages/shared-react`, also for Groceries.
- No native module or patch of our own on the iPhone.

## Testing Decisions

1. **Shared units:** the three phrases above, plus "chicken breast", "semi-skimmed milk", "no wait" corrections and hesitations in each language that has them.
2. **API tests** with the runtime mocked: AI off, a model that reads no images, nothing found, a clip or photo over the cap, and that no photo or clip is left on disk.
3. **Upgrade test:** a saved video block with transcription, with and without video imports on.
4. **Web E2E:** speaking with Chromium's fake microphone, a photo by file, the offline state, and plain HTTP.
5. **iPhone:** Maestro flows with speech faked, and Mike's device check (ticket 14).

## Decided while writing, for Mike to veto

- Turning "Use on-device AI" off lets the server's AI read the phrase where AI is on.
- Things in a photo are named in the app's language.
- The shutter needs a connection and hides where the server's AI is off. A model that reads no images gives a message that says so.
- Speaking on the web needs a connection.
- Web speaking has no switch of its own: setting a transcription provider turns it on for every member.

## Out of Scope

- Photos in Groceries.
- Reading a photo with the On-device Model, unless ticket 02 shows it is good enough and Mike wants it.
- Mixing languages in one talk, and reading printed dates.
- Admin settings on the iPhone.

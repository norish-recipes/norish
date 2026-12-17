# Pantry: a new Add screen, barcode scanning and speaking

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-15. Target Version: 0.29.0. The vocabulary is CONTEXT.md's **Pantry**, **Pantry Ingredient**, **Barcode**, **On-device Model** and **Device Preference**; the shape is ADR-0042 (Barcodes in each household's catalogue on a shared seed) and ADR-0046 (on-device models sit outside the AI Runtime). How it looks is settled on the canvas (ticket 01, Mike's picks in its Comments). The tickets are in `issues/`.

**Design:** https://claude.ai/artifact/PUrDtTF6WpSjCZA1GnjsJs (iPhone boards follow the native kit; web keeps its panel). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

## Problem Statement

The Pantry became a grid of food cards with amounts and Expiry Dates, but adding to it still looks and works like the old list. "From your recipes" and the catalogue matches are plain rows with a "+", and a "+" adds the bare food, skipping the amount, unit and date a typed food gets. Adding a week's shopping means typing every food. Scanning the packs or saying what came home would be faster, and Norish can do neither.

## Solution

**One Add screen on both apps.** Suggestions and matches are drawn in the Pantry's own card style. Nothing is added until the sheet's Add (always shown, greyed while there is nothing to add): a suggestion's + puts the food on the "to add" list as it is, for staples such as salt; a tap opens the same amount, unit and date step a typed food gets, and its Done puts the food on the list with them. A food already in the Pantry is offered the same way. A single typed food that no tile matches gets a tile of its own, the name as typed with "Add as typed" under it and no icon; text naming no food gets none. Suggestions still come from "From your recipes" alone. Add adds every row and closes; neither app's Add screen has a switch (device check, 2026-12-16).

**Scanning a barcode** (iPhone; web over HTTPS on a device with a camera). A scan button sits beside the Add field.

- "Add multiple" off: one scan closes the camera and opens the entry step with the food and its pack size filled in and the date empty; Done puts it on the list.
- "Add multiple" on: the camera stays open and each scan becomes a row in a "to add" list under the viewfinder. A second scan of the same code adds a pack to its row. Save adds every row and closes, staying while a row still asks which food it is.
- The "Add multiple" switch lives in the scanner only and chooses whether the camera keeps scanning.
- A code the household has taught is answered at once. Otherwise the row shows that it is looking the code up and fills in when Open Food Facts answers; a code it doesn't know, or a lookup that fails, makes the row ask for the food.
- One scan is one pack, at the pack's size; a pack of unknown size counts 1.
- Saving a scanned pack teaches the household that code: its food, and the pack size its first answer gave. Changing the food re-teaches the food; changing the amount never teaches the size.
- The entry is named for its food. No brand or product name is kept.
- Scanning needs a connection; offline the button is disabled and says so.
- The scanner credits Open Food Facts while the lookup is on.

**Speaking** (iPhone only). A mic button sits beside the scan button and shows where iOS lists a speech locale of the app's language, whatever the phone's language. Recognition stays on the device. Where none of its locales runs on the device (the language's dictation files are missing, or Dictation is off), the listening view stays and says in one line to turn on Dictation and add the language in Settings > General > Keyboard (iOS hides its Dictation Languages while Dictation is off), with no Settings button (it would open only the app's own page).

- Tap it and talk for as long as you like; tap again to stop. The words show as they are heard.
- Rows appear in the same "to add" list as the words arrive, read the way the Pantry's field reads typed text: commas and "and" split foods, amounts and units are taken off the front. A trailing date phrase ("best before Friday", "use by the 20th") comes off the name and sets the date where the plain reading can read it; if that proves hard, the words stay for the member to delete.
- At each pause the On-device Model reads that phrase again, and its rows replace the plain reading's, with "Friday" turned into a date.
- Where the model can't run, the plain reading is all there is. A quiet line in the listening view says why only when the reader can act on it: Apple Intelligence is off, or not ready (iOS answers the same for a download and for Siri in another language than the iPhone, so the line points at Siri in Settings).
- Close leaves listening for the Add screen with the list kept, as in the scanner; there is no keyboard button.
- "Use on-device AI" in the app's Preferences turns the model off. It is a Device Preference, on by default, shown only on iPhones that can run the model, and no server AI setting reaches it.
- It works offline: what is heard and read never leaves the phone, and the rows are saved as typed adds are.

**The "to add" list** is the same for the Add screen, continuous scanning and speaking. Each row is a food, an amount and a date chip; a row can be opened to correct it or removed, and nothing is added until Save. Scanning and speaking are never on at the same time.

## User Stories

1. As a household member, I want suggestions that look like my Pantry and let me give an amount and date, so that adding from them isn't a second-class path.
2. As a member unpacking the shopping, I want to scan pack after pack and save once.
3. As a member adding one thing, I want one scan to fill in the food and its size and ask me only for the date.
4. As a member with my hands full, I want to say "two litres of milk best before Friday, a loaf of bread and six eggs" and check the rows before saving.
5. As a member on an older iPhone, I want speaking to work, even if it understands less.
6. As a member who doesn't want the on-device AI, I want to switch it off.
7. As an administrator, I want to switch off the Open Food Facts lookup.

## Implementation Decisions

**Barcodes in the catalogue (ADR-0042).**

- A household's Barcodes: one row per household and code, naming the food and the taught pack size as an amount and a unit stored as a Grocery's (`storedUnit`). It follows its food the way a Pantry Ingredient does: merging foods or moving a spelling carries it, deleting the food forgets it, merging households keeps the target household's answer where both have one.
- Open Food Facts' answers: one instance-wide row per code, keeping only what Norish reads: the product name, the pack quantity and unit, and the ingredient taxonomy tags. Each household turns it into a food through its own catalogue, so nothing one household taught reaches another.
- Choosing the food from an Open Food Facts answer: the ingredient tags that name a seeded food (by its Open Food Facts id); where those foods lie on one line of kinds, the most specific ("en:semi-skimmed-milk" over "en:milk"). Otherwise the product name, resolved as a typed name is. Otherwise nothing, and the row asks.

**The lookup.** The server asks Open Food Facts' v3 product endpoint, with a User-Agent naming Norish and its version, only for a code no household on the instance has asked about. One request per code, no retries: a failure, a "not found", or a busy answer gives no food and the row asks. A switch in the admin Catalogue section, kept in server config and on by default, turns the lookup off. Admin settings stay web-only.

**API.**

- A Pantry procedure reads a code for the member's household: the household's Barcode, else Open Food Facts' answer, giving a food or a name to resolve, a pack size, or nothing.
- `pantry.addFood` takes an optional code. Adding with a code teaches the household in the same transaction: the food always, the pack size only when the household had no answer yet.
- Speaking needs no new procedure: its rows go through `pantry.addFood` and the outbox like any typed add.

**The "to add" list** is one hook in `packages/shared-react`, used by both apps' Add screens and scanners and by the iPhone's listening view: rows, a second scan of a code adding a pack, edits, removal, and Save adding every row through the existing add.

**Web scanning.** The `barcode-detector` polyfill (zxing) uses the browser's own `BarcodeDetector` where there is one and its wasm reader elsewhere. The instance serves the wasm itself and loads it only when the scanner opens; nothing is fetched from a CDN. The scan button shows only in a secure context with a video input.

**iPhone scanning.** `expo-camera`'s `CameraView` with EAN-13, EAN-8, UPC-A and UPC-E, under Norish's own viewfinder so the "to add" list fits below it. The camera permission text is reworded to cover scanning.

**iPhone speaking.** `expo-speech-recognition` on the device only (`requiresOnDeviceRecognition`), continuous, with partial results, in the app's language. The microphone and speech recognition permissions are added. `app.json` currently switches the microphone permission off through `expo-image-picker`, and that has to change.

**The On-device Model (ADR-0046).** `@react-native-ai/apple`, on the AI SDK line the server uses, in one module of the iPhone app that the listening view asks; nothing else imports the SDK. Its instructions are in code. It answers a list of food, amount, unit and date for one phrase, checked against a schema, and is given the next two weeks as a calendar in the app's language so it looks a date up instead of working it out. A failed or invalid answer keeps the plain reading. Availability comes from the library's model info: no model on the device, Apple Intelligence off, still downloading, or the language unsupported. The AI boundary section in `AGENTS.md` gains a line for this module.

**The Device Preference** is `pantryOnDeviceModel`, beside `pantryExpiryNotifications`.

## Testing Decisions

1. **Shared unit tests:** choosing a food from Open Food Facts' tags; the "to add" list (a second scan adds a pack, edits, removal, Save); the plain reading of a phrase into rows; checking the model's answer and falling back.
2. **Repository tests** against Postgres: teaching a Barcode (food always, size once, amount never); household B never reads A's Barcode but does share Open Food Facts' answer; merging foods, moving a spelling, deleting a food and merging households.
3. **API tests** with Open Food Facts mocked: found, not found, busy, failed, switch off (no request), and a code asked twice makes one request.
4. **Web E2E** in `pantry.e2e.ts`: the new Add screen, per-product and continuous scanning through Chromium's fake camera fed a recording of a barcode, the offline state, and no scan button on plain HTTP.
5. **iPhone:** Maestro flows beside `pantry-*.yaml` for the new Add sheet and the Preferences switch, a look on the simulator in light and dark. The camera, the microphone and the On-device Model need a real iPhone: ticket 11.

## Decided while writing, for Mike to veto

These follow from the answers but nobody was asked:

- Open Food Facts' answers are kept with no expiry or refresh, and a "not found" is not kept, so a product added there later is found on the next scan.
- A busy or failed lookup makes the row ask at once; nothing waits or retries.
- A multipack's size is its total as Open Food Facts gives it (6 × 33 cl is 1.98 l).
- The User-Agent's contact is the project's GitHub address, never an administrator's email.
- After Save a Barcode is shown nowhere; a wrong one is fixed by scanning it again.
- The model sees the phrase and the calendar, not the household's foods.
- A language the On-device Model doesn't support gets no warning line, like an iPhone that can't run it.
- Desktop web shows the scan button wherever a camera is present.
- The entry step ends in Done, which puts the food on the list; only the sheet's Add saves.

## Out of Scope

- Groceries: scanning and speaking there follow once this is in use.
- Reading the printed date with the camera.
- Speaking on the web, and speech sent to the server's transcription.
- A page that lists or edits a household's Barcodes.
- Restocking from groceries, and comparing amounts with what a recipe needs.

## Further Notes

- Open Food Facts allows 15 product reads a minute per IP; shared answers and a household's own Barcodes keep a family's instance far below it.
- The On-device Model needs iOS 26 and an Apple Intelligence iPhone (15 Pro or later). Speech recognition on the device works on every supported iOS version, per language where its dictation files are on the phone.
- Open Food Facts' data is ODbL; the credit line covers the attribution, and the answers stay inside the instance.

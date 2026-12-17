# 11: Device check on a real iPhone

**What to build:** a TestFlight build (uploaded, never published) that Mike checks on his phone, since the simulator has no camera, an unreliable microphone and no Apple Intelligence.

**Blocked by:** 07, 08, 09

**Status:** ready-for-human

- [ ] Scanning a known, an Open Food Facts and an unknown code, per pack and continuously, and the same code twice.
- [ ] Speaking in Dutch and English, with the model on, switched off, and with Apple Intelligence off (the warning line).
- [ ] The permission prompts read right; speaking works in flight mode.
- [ ] Mike's findings written into Comments and fixed.

## Comments
- What only a real iPhone can show, collected from tickets 07 to 10 and the final pass:
  - Camera: EAN-13, EAN-8, UPC-A and UPC-E are read; the torch; the haptic per pack; the same pack counts again only once it left the view; the camera stops in the background; the light glass sheet over a real picture.
  - Products: a multipack, a product with "and" in its name (one row, one food), and one made of a single ingredient. Open Food Facts lists ingredients, so by the spec's rule 100% peanut butter comes in as "peanut" and passata as "tomato". Mike, 2026-12-16: strange, but leave it.
  - Speaking: rows while talking, a pause between phrases, Dutch on the device, a phone set to English (Netherlands), days ("tot vrijdag", "until the 20th"), a call taking the microphone, music resuming.
  - The model: on ("melk brood eieren" as three foods), switched off, Apple Intelligence off or downloading (the line), how long a phrase takes.
  - Speaking in the app's language on a phone in another language (Dutch app on an English phone). A language without its dictation files, and Dictation off altogether, keep the listening view with the line to turn on Dictation and add the language in Settings > General > Keyboard; adding the language and coming back listens.
  - The scanner's frame: it closes around a real EAN-13, EAN-8, UPC-A and UPC-E, follows a moving pack, holds over a still one, goes back about a second after the pack leaves, stays on the code while a pack's step comes up, and jumps under Reduce Motion. Two packs at once: it stays on the newest. On a phone browser too.
  - Flight mode: speak and save, the rows arrive once back online.
  - VoiceOver: each scan once, nothing while listening, the count once at the end. The largest text size, and the Duo.
  - Phone browser: the scan button in Safari and Chrome Android over HTTPS, the back camera, no button over plain HTTP.
- Mike's first round on build 14, 2026-12-16 ("the rest works quite well"):
  1. [x] Dutch calls the Pantry "voorraad", not "voorraadkast"; the other languages are checked for the same room-or-cupboard word.
  2. [x] No speaking in Dutch. The microphone shows only where the phone's own language is the app's, and the library answers for the phone's language alone, so an app in Dutch on an English phone gets none. iOS also needs that language's dictation files on the phone. The app's language decides; a language whose files are missing says where to get them instead of hiding the microphone.
  3. [x] "Add another" becomes "Add multiple" ("Meerdere toevoegen").
  4. [x] A typed food nothing matches has nothing on screen to add it with: only the header's Add takes it. It gets a tile of its own.
  5. [x] The accessory on the Pantry says "Add items" ("Items toevoegen"), as on the list.
  6. [x] Restock takes several presses: a small target on a card that itself opens the food, then Done, then Save. One press opens the form, and its Save restocks and closes.
  7. [x] The switch does nothing useful on the Add screen: it goes there and stays in the scanner.
  8. [x] The scanner's frame finds the barcode and closes around it.
- Device fix A, 2026-12-16: 1, 3 to 7 done. 4 was no bug (Add took the text on both apps); the tile was missing. 6: the 34 pt pill sat on a card that opens the food, now 44 pt; Restock from the card opens a form whose Save restocks and closes, from the food page it keeps Done then Save.
- Device fix B, 2026-12-16: 2 and 8 done. 2: the app's language decides; the mic shows wherever iOS lists a locale of it, tried in the order that worked, the phone's own, the phone's region, the usual one, the rest. A start every locale turns down keeps the listening view with one line in iOS's own words for that path (no Settings button: it opens only Norish's page). On the simulator a French app on an English phone tried fr-FR, fr-BE, fr-CA and fr-CH, opened no audio session and showed the line. 8: both scanners move the frame to the code in the success colour and back after a second; covered by unit tests, the web E2E (desktop and a light phone) and fed events on iPhone.
- Both fixes reviewed and the findings fixed, 2026-12-17 (`571c678cc..d786e9d0c`). Kept as it is: on the web with Add multiple off the first pack's step takes the panel at once, so the frame isn't seen closing. Full browser suite 408, base path 12 and nine Pantry flows pass. Pushed at `3c245a615` (`v0.29.0-rc.9`, CI green), iOS 0.28.0 build 15 uploaded. Waiting for Mike's second round.
- Mike's second round, on build 15, 2026-12-17:
  1. [x] The Apple Intelligence line says only that it is off (and where to turn it on) or not ready yet, nothing about saying "and". Mike's iPhone was in English and Siri in Dutch: no download at all, though iOS answers `modelNotReady`.
  2. [x] Close in the listening view goes back to the Add screen, as the scanner's does; the keyboard button is gone.
  3. [x] The scanner reads a barcode only near the frame. Nothing in Norish or expo-camera limits it: `AVCaptureMetadataOutput` finds EAN and UPC codes only on scan lines around the picture's centre (Apple TN2325). Apple's Vision finds them anywhere (checked on drawn codes in the corners, at 160 of 1080 px, tilted and upright, about 7 ms each), but only a native module of our own reaches it; VisionCamera's ML Kit scanner has no Apple silicon simulator build and sends usage metrics to Google. Mike: keep expo-camera. The picture filled the screen, so its centre lay at the panel's top edge; it now ends above the panel with the square in its centre. How much that helps only his iPhone can show.
- Second round pushed at `169abc907` (`v0.29.0-rc.10`, CI green), iOS 0.28.0 build 16 uploaded 2026-12-17. Waiting for Mike's third round.
- Mike's third round, on build 16, 2026-12-17:
  1. [x] With many foods heard the words and the list scrolled as one. Each now scrolls by itself: the words (at most five lines) on top, the list under them, the button fixed below.
  2. [x] The model's corrections take a while and nothing showed it. The line under the button now says "Processing…" (Mike's wording) with a spinner, until every finished phrase is answered.
  Checked on the simulator with speech and the model faked: light, dark, Dutch, the largest text, the Duo closed and unfolded; `pantry-speak` and `pantry-add-from-sheet` pass.

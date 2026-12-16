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
  - With Siri and Dictation off the microphone hides without a reason: the library can't tell that apart from missing speech files.
  - Flight mode: speak and save, the rows arrive once back online.
  - VoiceOver: each scan once, nothing while listening, the count once at the end. The largest text size, and the Duo.
  - Phone browser: the scan button in Safari and Chrome Android over HTTPS, the back camera, no button over plain HTTP.
- Mike's first round on build 14, 2026-12-16 ("the rest works quite well"):
  1. [x] Dutch calls the Pantry "voorraad", not "voorraadkast"; the other languages are checked for the same room-or-cupboard word.
  2. [ ] No speaking in Dutch. The microphone shows only where the phone's own language is the app's, and the library answers for the phone's language alone, so an app in Dutch on an English phone gets none. iOS also needs that language's dictation files on the phone. The app's language decides; a language whose files are missing says where to get them instead of hiding the microphone.
  3. [x] "Add another" becomes "Add multiple" ("Meerdere toevoegen").
  4. [x] A typed food nothing matches has nothing on screen to add it with: only the header's Add takes it. It gets a tile of its own.
  5. [x] The accessory on the Pantry says "Add items" ("Items toevoegen"), as on the list.
  6. [x] Restock takes several presses: a small target on a card that itself opens the food, then Done, then Save. One press opens the form, and its Save restocks and closes.
  7. [x] The switch does nothing useful on the Add screen: it goes there and stays in the scanner.
  8. [ ] The scanner's frame finds the barcode and closes around it.
- Device fix A, 2026-12-16: 1, 3 to 7 done. 4 was no bug (Add took the text on both apps); the tile was missing. 6: the 34 pt pill sat on a card that opens the food, now 44 pt; Restock from the card opens a form whose Save restocks and closes, from the food page it keeps Done then Save.

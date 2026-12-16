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

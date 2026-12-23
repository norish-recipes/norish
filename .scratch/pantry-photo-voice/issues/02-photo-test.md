# 02: How well are grocery photos read?

**What to build:** a throwaway test, no product code, of who reads a grocery photo well enough.

**Blocked by:** none (needs about ten photos from Mike: a full counter, a fridge shelf, a bag just unpacked, Dutch packaging)

**Status:** ready-for-human

- [x] The photos stay out of the repository. Mike agrees which provider sees them.
- [x] The server's vision model: foods found, missed and made up, amounts right and wrong, and how close the places are, as a point and as a box.
- [ ] The On-device Model on Mike's iPhone (iOS 27, through `@react-native-ai/apple`'s image prompts): the same counts, and the time per photo.
- [ ] A short table in Comments. Mike picked tight boxes in 01; this says which providers' boxes are tight enough to show, and when a photo stays plain. Mike decides whether the iPhone reads photos on the device; a yes becomes a ticket of its own.

## Comments

**2026-12-23, results.** Changed by Mike the same day: public photos from the web, not his own, so nobody's consent is needed for which provider sees them. Ten photos from Unsplash and Wikimedia Commons (kitchen counter, two fridges, a dim fridge as the hard case, two paper bags, two unpacked hauls, a Dutch meal kit, two Albert Heijn packs), none in the repository. What is in each was written down before any model ran; boxes and points were drawn on copies and judged by eye.

**Tested:** OpenAI `gpt-6.1-terra` only (the dev instance's provider and model, the one key on this machine). **Not tested:** Anthropic, Google, Mistral, Groq, DeepSeek, Perplexity, Azure, OpenAI-compatible endpoints and LM Studio (no key or endpoint in the dev AI settings or `.env.local`), and Ollama (not running).

| Provider, final prompt, 1568 px | Found | Missed | Made up | Amounts right / wrong | Point inside | Box tight / loose / wrong | Seconds per photo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OpenAI `gpt-6.1-terra` | 71 of 80 | 9 | 2 | 26 / 0 | 76 of 76 | 75 / 1 / 0 | median 12, max 15 |

- **Missed:** unlabelled green bottles, a soda and an oil bottle lying in a fridge, a sachet, a cereal box, apple juice, butter in paper, tulips, and a crab.
- **Made up:** the crab read as "roast chicken" (most runs), the cereal box as "berries".
- **Amounts:** counts and pack sizes were trustworthy. Two egg cartons answer "2", which reads as two eggs.

**Boxes:** OpenAI's are tight enough to show. A photo stays plain only when no box in the answer is usable (missing, outside 0 to 1, or right/bottom not past left/top); a single bad box drops and its row stays. Nothing is known about other providers.

**For ticket 10:**

- **Box form:** fractions 0 to 1 with named keys, `{left, top, right, bottom}`, and `{x, y}` for a point. Fractions, pixels of the sent image and 0-1000 gave practically the same boxes on OpenAI, so fractions need no image size. Gemini (documented best at 0-1000 `[ymin, xmin, ymax, xmax]`) and Claude (pixels of the image it sees) are unmeasured; with the check above, an answer in other units leaves the photo plain.
- **Image size:** longest side 1568 px, JPEG quality 85 (about 2400 input tokens with the prompt). 1024 px was no faster, found as much, but lost pack sizes on small labels and called a pack of white blocks "eggs".
- **Reasoning effort:** `providerOptions.openai.reasoningEffort: "low"` halved the time (median 6 s against 14 s, 72 finds against 73, tried on the second prompt). The runtime passes no such option for OpenAI today.
- **Language:** Dutch names came out right ("bosui", "amandelmelk", "fritessaus") with the same prompt.
- **Surprises:** telling the model to leave out what it can't identify cost 15 finds in 73, including five bottles of orange juice. "One box around all of them" drew a box across the whole fridge for two egg cartons on different shelves; the wording below fixes that, at the price of sometimes boxing only one of several pears. `temperature` is ignored by this model (the SDK warns).

System message: `You read photos of groceries for a household pantry. You report only what is visible in the photo and never invent items or amounts.`

Prompt (`{language}` filled in), with structured output `{items: [{name, amount: string|null, point|null, box|null}]}`:

```
List the groceries in this photo so they can be added to the pantry.

- Include everything bought with the groceries: food, drink and household goods such as toilet paper or washing-up liquid. Leave out bags, plates, bowls, containers without groceries, furniture, house plants and decoration.
- name: what you would write on a shopping list, in {language}, such as "milk" or "chopped tomatoes". No brand, unless the brand is what people call the thing.
- amount: only a number of things you can count in the photo ("3") or a pack size you can read on the pack ("500 ml", "450 g"). Otherwise null. Never guess or estimate, and never give a date.
- Several of the same thing are one entry, with their number as the amount. The box goes around those that lie together; if they are spread apart, box only one of them or one group, never the space between.
- Go over the whole photo, shelf by shelf, and include things without a label: name them by what their shape and contents show (bottles of orange liquid are "orange juice", a moulded cardboard carton is "eggs").
- Leave a thing out only when you cannot tell what kind of food or product it is, such as an opaque bag or a covered bowl.
- box: the tightest rectangle around the visible part of the thing. point: one spot that lies on the thing itself. Give both as fractions of the image from 0 to 1: x and left/right are fractions of the width, y and top/bottom of the height. Use null for both if you cannot place it.
```

**On-device Model:** Mac, not the iPhone: not measured, Apple's model on this Mac answers `unavailable (modelNotReady)` although FoundationModels takes image attachments on macOS 27. The On-device box waits for Mike's device check (ticket 14).

The last box stays open for Mike's decision on whether the iPhone reads photos on the device; the table and the box verdict are above.

**2026-12-24, gatekeeper.** The measurement is done and ticket 10 is unblocked. The status stays ready-for-human for three things only Mike can close: the On-device Model on his iPhone (with ticket 14), Gemini's and Claude's boxes (no key for either on this machine), and his decision on reading photos on the device. No code review ran: there is no product code.

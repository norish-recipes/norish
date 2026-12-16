# 09: The On-device Model

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** at each pause the On-device Model rereads the phrase and its rows replace the plain reading's. See the spec, "The On-device Model" and "The Device Preference", and ADR-0046.

**Blocked by:** 08

**Status:** done

- [x] `@react-native-ai/apple` in one module of the iPhone app, with its Expo polyfills; nothing else imports the AI SDK.
- [x] Instructions in code; a schema for food, amount, unit and date; a two-week calendar in the app's language; a failed or invalid answer keeps the plain reading.
- [x] The warning line only for Apple Intelligence off or still downloading.
- [x] `pantryOnDeviceModel` Device Preference, on by default, its switch in the app's Preferences only where the model can run. No server AI setting reaches it.
- [x] `AGENTS.md`'s AI boundary gains a line for this module.
- [x] New strings in every locale. No patch or local native module.
- [x] **Tests:** units for checking the answer, the calendar and the fallback, with the model faked.

## Comments

- Built: 10 s limit per phrase. Answers go through a schema, then a check against the phrase; anything that fails keeps the plain rows. No polyfill packages: Expo 58's runtime and Metro already provide them. Lint keeps `ai`, `@ai-sdk/*` and `@react-native-ai/*` inside `src/lib/on-device-model.ts`.
- Deviation: the model names the day (`when`, the words said) and code looks it up in the calendar. On iOS 27.2 the model alone dated "Friday" Dec 17 (en) and Dec 19 (nl) on 2026-12-16; with the lookup both runs gave milk 2 l Dec 18, bread 1×, eggs 6×.
- Simulator: the library does not compile for x86_64 (`SpotlightSearchTool`, upstream too), so simulator builds need `ARCHS=arm64`; arm64 and device builds are fine. Preference hint shortened to fit the one-line settings subtitle.
- 0.28 servers refuse the new key when the switch is saved, because the schema is strict. Reads fall back to on and other preferences still save; rc HEAD can't reach 0.28 anyway. Unticked: the AGENTS.md line (docs writer). Still open: 08's M2, the mic hidden with Siri/Dictation off.
- Only a real iPhone can show: real speech feeding growing phrases, model latency on device, Dutch quality beyond this one sentence, and the downloading state.
- Review of a933863be..5fa68f1fe (Spec: Astra 6.3 high, 25 answers run through the check: 11 wrong let through, one right refused; Standards: Haiku). To fix: F1 to F3 the check of an answer (foods lost, doubled or joined, amounts and units not said, dates); F4 rows the member touched; F5 old phrases asked again; F6 the preference before it is read; F7 the warning line in an unsupported language; F8 "peren" refused; N1 one tokenizer, the app's serial queue, one date writer; N2 the typed add's schema; N3 the switch in an unsupported language; N4 names, exports, import; and M2 of ticket 08.
- Rejected: 0.28 refusing the new key (the app's version gate keeps this build off such a server); the missing AGENTS.md line and the uncommitted ADR-0046 (the docs writer's, and another session's files).
- Gatekeeper's decision on the check: the model decides where a food's name starts and ends and which words are its day; what was said decides the rest. Anything it can't show in the words keeps the plain rows.
- Fixed in d8749af49..fa79366fc: F1 to F8, N1 to N4. M2 of ticket 08 can't be fixed: the library reports Siri off and missing speech assets as the same event.
- Re-review of 5fa68f1fe..fa79366fc (Astra 6.3 high, 86 answers). To fix: R1 names matched by word instead of by place ("green apples and green beans"), and across a comma; R2 an amount nobody said; R3 a day number left out of `when` read as the amount; R4 "two 500g bags" as 2 g, and units taken over a comma; R5 a said year ignored; R6 "18. Dezember" split at its point; R7 an open row holding back other phrases' answers; R8 phrases spoken while the preference is off asked once it is on again.
- Rejected: a new phrase waiting up to 10 s for an old call to time out. Its plain rows are on the list meanwhile.
- Gatekeeper's decision: the model no longer answers an amount or unit. It marks each food's name and day words; the plain reading takes amount and unit from the words around the name. That ends R2 and R4 and the refusals over a unit nobody said. Also G1: a date given without its words is taken from the words after the name, under the same rules.
- G2, seen in ticket 10's picture, to fix: a spoken or typed row leaves its icon's place empty also where the pantry or the offers know the food.
- Fixed in e7111fafb, 8f1f729db, acf49111c, 65e66cc60, 806fa80f9: R1 to R8, G1, G2. Real model, 12 phrases: no wrong rows, 5 plain. Three rules beyond the decision, kept: a weekday or "tomorrow" no food took refuses the answer; a date without its words starts at the first day word; a name does not run into a part that starts with an amount.
- G3, to fix with ticket 10's round: without amounts in its schema the model leaves the day out of the spec's own phrase ("two litres of milk best before Friday, a loaf of bread and six eggs"), which then stays plain. The day's words after a name are read whether or not the model gave a date.
- G3 fixed in 14273d868. Real model, 12 phrases: no wrong rows, 3 plain ("two 500g bags of flour", "macaroni met kaas en twee uien", "tot volgende week maandag"); the spec's phrase is dated in English and Dutch.
- Review of b771d45e6..ab3eb440b (Spec: Astra 6.3 high, 212 answers in 19 locales; Standards: Haiku). To fix, also for ticket 10's Change: P1 Change on a spoken row searched the server with the words heard before the member typed; P2 a day bound to the food after it; P3 day words that swallow foods, amounts or a day number; P4 "eggs six and milk", "2% milk"; P5 an open row emptied by its phrase's last reading; P6 a phrase spoken while the switch was off asked after all as it goes on; P7 icons matched pair by pair, 4 s for 30 rows against 1,000 foods; P8 "2% milk" to "milk" lost as the same food; H1 to H4, H6 to H10 the Standards findings (a shared row-entry hook, one icon function from the hook, helpers instead of copies, the check in named steps).
- Rejected: H5 in part, the tables keep their shapes besides the doubled articles. "Milk then eggs until Friday" answered as milk alone stays possible: nothing tells "then eggs" from "best before".
- Gatekeeper's decision: the model no longer answers the day's words either, only each food's name and a date. The code finds the day's words after a name, and everything around a name has to be explained or the plain rows stay.
- Fixed in 08938ed4c, f472ea1f7, 1cc821f2c, 93de11178: P1 to P8 and the Standards findings. Real model, 12 phrases twice: no wrong rows, 2 plain. The ignored Done tap is Maestro's only (it types as a hardware keyboard, so the screen keyboard slides back under the tap), and "keiharde" was that tap landing on a suggestion.
- C1, to fix: "Milk, best before Friday" stays plain, and iOS writes such commas itself. A part that names no food and holds a day belongs to the food before it.
- Re-review of ab3eb440b..93de11178 (Astra 6.3 high). To fix: Q1 an empty last reading deletes the other rows of an opened row's phrase; Q2 a phrase that turns into the going-on kind doubles an opened row, and the "off" mark is lost there; Q3 "18.12.2026" as 18.12; Q4 "milk 18 litres December 18"; Q5 "the twenty fifth of December" with a wrong date, "next Friday" years away; Q6 a name answered with its amount or day in it; Q7 weekdays of two words ("sexta-feira"); Q8 "2 % milk"; Q9 the count said at the end; Q10 an exact name's icon before a same food's.
- Gatekeeper's decision: opening a row ends the talk and makes its whole phrase the member's. What the check can't read for certain is refused, not read better.
- Fixed in 08d6718f8..c5fe1063e: C1, Q1 to Q10. Real model, 14 phrases twice: no wrong rows. "Friday pizza" stays plain: nothing tells a dish named after a day from a pizza dated Friday.
- For the final pass: Z1 words after a name that are neither amount nor day vanish without a date ("leite até sexta"); they keep the plain rows where the model gave that food a date. Z2 Portuguese weekdays in their short form.
- Final shape (see `../final-pass.md`): the plain reading reads days, on every iPhone; the model only names foods, so no amount or date of its own is used. The calendar in the third box is gone with that.

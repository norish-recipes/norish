# Hebrew (he)

Status: ready-for-human
Issue: [#822](https://github.com/norish-recipes/norish/issues/822)

Hebrew as a bundled locale: the UI in Hebrew, laid out right to left (the RTL layout `getLocaleDirection` already gives `he`), and Hebrew recipes read the way the other languages' are.

## Scope

- `he` in `LOCALE_CATALOG`, its message loaders, the iOS `CFBundleLocalizations`, and the mobile Intl polyfills' locale data (plural rules, list format, display names).
- All seven message files translated. Voice: verbal nouns for actions and titles (שמירה, הוספת מתכון) and impersonal phrasing for instructions (יש לבחור…, ניתן ל…); the user is never addressed in the second person, so no form has to pick a gender. Hebrew plurals use `one`, `two` and `other` only. Abbreviations use geresh and gershayim (ק״ג, דק׳), never an ASCII quote, which ICU reads as an escape.
- Recipe reading: every unit's Hebrew names (כוס, כף, כפית, גרם, ק״ג, מ״ל, גביע, שקיק…), timer words (שעה, דקות, דק׳), range words (עד, או), ingredient words (preparations in their four gender and number forms, sizes, forms, the plural endings ים/ות/יות), repeat words (כל שבוע ביום שלישי, כל יום שני, פעם בחודש), recipe-page words, the junk pile (version 4, so a running server seeds them once), and `he` among the catalogue languages.
- A unit name holding a quote or geresh mark is read like a multi-word name: the parser's word split cut "ק״ג" into "ק" and "״ג", so "1 ק״ג תפוחי אדמה" read no unit. A typed ASCII quote (ק"ג) reads the same.
- Rolling text (the Library and Groceries headings, the nutrition portions control) runs its slots the way its value is written: right to left for a right-to-left word, so "הספרייה" no longer reads "היירפסה", and left to right for the digits inside it, so "12 מנות" no longer reads "21". The mobile row did the same, following the app's direction.

## Acceptance

- [x] Every key of `en` in `he`, ICU-valid, with the same placeholders and tags (`locale-keys.test.ts` and a stricter one-off check).
- [x] Hebrew ingredient lines, timers and repeats read as written (`hebrew-ingredient-lines.test.ts`, the timer and recurrence parser tests, `multi-word-units.test.ts`).
- [x] The generated-lines snapshot moved only by new Hebrew lines and the sample's reshuffle; no existing line reads differently.
- [x] Release notes (0.29.0).
- [x] Reviewed in the browser by a Hebrew reader on a self-hosted instance; the reversed rolling text came from that review.
- [ ] Reviewed on iPhone.
- [ ] Screenshots of the Hebrew UI for the docs.

## Follow-ups

- Amounts written as words: "חצי כוס", "כוס וחצי", "רבע כפית", "שתי ביצים". The parser reads digits and fractions only, in every language ("half cup sugar" and "eine halbe Tasse" read no amount either), so this is a parser feature, not Hebrew data.
- Timers without a number: "חצי שעה", "רבע שעה", "שעתיים", and "שעה" meaning one hour.
- Prefix letters glued to a word: "ומלח" (and salt), "כ-200 גרם" (about 200 g).
- The week starts on Monday in every locale; Israel starts it on Sunday (`Intl.Locale("he").getWeekInfo().firstDay` is 7).

## Comments

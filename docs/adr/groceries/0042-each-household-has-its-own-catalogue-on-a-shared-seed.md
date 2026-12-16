# Each household has its own catalogue on a shared seed

If one spelling were one food across the whole server, one household could decide what another household's text means. Any of these would change what household B's lines and groceries resolve to:

- a spelling household A adds, even to a seeded food;
- a food that A's groceries mint;
- a junk mark A makes;
- a Barcode A teaches.

A's foods, icons and AI Changes would also list on B's Ingredients page and in the export.

**Each household's catalogue is the shared seed plus its own foods, spellings, junk marks and Barcodes.**

- A spelling is unique within a household and among the seed. Where a household's own spelling and the seed's are the same, the household's wins for that household.
- Resolution reads only the household's spellings and the seed's.
- A seed refresh never takes over or changes a household's own food.
- A mint lands in the household whose recipe, grocery or pantry triggered it.
- AI review, Catalogue Cleanup and Fill Gaps run inside one household and never merge, move or parent across households.
- Merging needs edit rights on both foods, so it never crosses households.
- A Barcode a household taught wins for that household. A code it has not taught reads what Open Food Facts says about it, which the instance keeps once for every household: it is public data, as the seed is, and each household reads it through its own catalogue.

The seed is the administrator's. A household's spelling on a seeded food belongs to that household.

## Considered Options

- **Let the Permission Policy decide**, so that at Everyone households share their teaching. Narrowing the policy would then have to split every food two households came to share. Widening it would have to choose between two households' foods with the same spelling.
- **Hide other households' foods from lists only.** Resolution would still cross households, and that is the leak.
- **Share taught Barcodes across the instance.** One household's wrong answer would change every other household's scans, and an answer may name a food only that household has.
- **Download Open Food Facts' product database**, as the taxonomy is fetched. Gigabytes per instance (ADR-0039 rejected it for nutrition) to answer the few hundred codes a household ever scans; one lookup per new code does it.
- **Let each phone or household ask Open Food Facts itself.** The same public answer would be asked again per household against its rate limit, and an administrator could not switch the lookup off.

## Consequences

- Households share the seed and Open Food Facts' answers, and nothing else of the catalogue.
- The server asks Open Food Facts, under an administrator's switch, and only for a code no one on the instance has asked about.
- The catalogue export (ADR-0038) is the seed plus the reader's household's own foods.
- Using another household's recipe reads its lines through your own catalogue. Adding it to groceries, pantry coverage and your household's worked-out nutrition all resolve each line's text again.
- Any member edits the household's own foods. There is no separate ingredient permission policy.
- A food added by hand is never removed by the unused sweep or by AI. Minted foods keep the 90-day rule.
- The upgrade splits each non-seed food used by several households into a copy per household. The minting household keeps the original.

# 02: Barcodes on the server

**What to build:** a code can be read for a household and taught by an add, with Open Food Facts' answers shared across the instance. See the spec, "Barcodes in the catalogue", "The lookup" and "API", and ADR-0042.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] The schema and a generated migration: a household's Barcodes (household, code, food, pack amount and unit) and the instance's Open Food Facts answers (code, product name, pack quantity and unit, ingredient tags). Query builder only.
- [ ] Choosing the food from an answer's tags, as a pure function: the most specific seeded food on one line of kinds, else the product name, else nothing.
- [ ] The lookup: v3 endpoint, Norish's User-Agent, one request per new code, no retries; not found, busy or failed gives nothing. A switch in the admin Catalogue section, kept in server config, on by default.
- [ ] A Pantry procedure reads a code for the member's household; `pantry.addFood` takes an optional code and teaches it in the same transaction (food always, size only when the household had no answer).
- [ ] Barcodes follow their food: merging foods and moving a spelling carry them, deleting the food forgets them, merging households keeps the target's answer.
- [ ] **Tests:** units for the food choice; repository tests for teaching, household isolation, the shared answer and every move; API tests with Open Food Facts mocked, the switch off included.

## Comments

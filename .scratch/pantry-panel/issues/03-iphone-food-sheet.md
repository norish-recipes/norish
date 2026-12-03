# 03: The food sheet on iPhone

**What to build:** today's food sheet with Remove/Add instead of the switch, and a groceries row that does something. See the spec and the canvas board "E · iPhone, food open".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] `apps/mobile/src/features/groceries/screens/food-screen.tsx`: the card reads **In your pantry · Remove**, or **Not in your pantry · Add** once Remove is tapped.
- [ ] A second row, always shown: **In groceries · Remove** or **Not in groceries · Add**.
- [ ] Remove is the danger `PillButton` and Add the plain one, both the same size.
- [ ] Save stays the written header action, disabled until something changes. It applies the draft and closes the sheet; Close throws it away.
- [ ] The sheet still closes when a housemate takes the food out, and Save doesn't close it twice.
- [ ] **Tests:** `apps/mobile/maestro/pantry-filter-remove.yaml` removes a food with Remove + Save and sees it gone. A flow (or a step) takes a food off groceries and sees its lines gone. Run on the simulator before closing.

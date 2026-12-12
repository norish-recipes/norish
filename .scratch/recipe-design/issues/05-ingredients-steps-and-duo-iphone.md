# 05: Ingredients, Steps and the Duo columns on the iPhone

**What to build:** the Ingredients and Steps cards as drawn, and the unfolded page as two independent columns. Cook mode follows wherever it shares the rows or the step line. See the spec, "Ingredients", "Steps" and the Duo lines under "Header".

**Blocked by:** None, can start immediately

**Status:** ready-for-agent

- [ ] Neither card has a title; both keep a name for VoiceOver. Stepper left, options button right. Tapping the number still opens the Servings sheet.
- [ ] Amount and unit in the accent colour, group headings in the accent colour with no hairline directly above them, Add to groceries as a text button.
- [ ] A step starts with its number inside the sentence, without "of N", with a hairline between steps. Tapping still marks a step done, and timers in the sentence stay pressable.
- [ ] The step ingredient line keeps its text when it opens, the chevron sits at the far end and turns, and the list has amounts and no ticks. Right in cook mode too.
- [ ] Unfolded: photo and Ingredients left, title, facts, switch and tab right, each column starting at the top. Ingredients stay in view while the right column scrolls.
- [ ] Folding and unfolding keeps the servings, ticks, done steps, open lines and selected tab.
- [ ] Nothing sits under the side bar or the Cook button at the end of the page, in both Duo states.
- [ ] The skeleton matches the page, also unfolded, where it is still one column today (carried over from ticket 04's review).
- [ ] **Tests:** component tests for step rows, the step line and the controls. `recipe-tabs.yaml`, `recipe-controls.yaml`, `duo-recipe.yaml` and `duo-cook.yaml` follow and pass on the simulator.

## Comments

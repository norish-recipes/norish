# 10: The server reads a grocery photo

**What to build:** a procedure for signed-in members that takes a photo and answers the groceries in it.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] The new Prompt answers a name in the app's language, an amount only where counted or read off the pack, and a tight box around it where it can give one. Providers answer boxes in different forms (Gemini 0-1000, Claude pixels of the image it sees); the apps get one form.
- [ ] A box outside the photo, or one that can't be right, is dropped and its row kept. Amounts are read as typed text is.
- [ ] The photo is capped, never written to storage and never logged.
- [ ] A model that reads no images gives an error the apps can explain. The apps can tell whether photos are read at all.
- [ ] **Tests:** the API tests in the spec.

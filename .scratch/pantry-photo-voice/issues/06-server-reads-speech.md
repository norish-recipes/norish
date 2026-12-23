# 06: The server reads a phrase, and hears one

**What to build:** two procedures for signed-in members: a phrase's text to the foods in it, and a clip of one phrase to its text.

**Blocked by:** 03, 04

**Status:** ready-for-agent

- [ ] The new Prompt names foods only, and its answer goes through the reading of 03. The Prompt shows in the admin prompts, and CONTEXT.md's count of Prompts is right.
- [ ] A clip is capped in size and length, converted as a video's audio is, and deleted afterwards, also on failure. The words said are never logged.
- [ ] The apps can tell whether the server reads phrases and whether it transcribes, without seeing any setting.
- [ ] **Tests:** the API tests in the spec.

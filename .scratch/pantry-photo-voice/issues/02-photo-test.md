# 02: How well are grocery photos read?

**What to build:** a throwaway test, no product code, of who reads a grocery photo well enough.

**Blocked by:** none (needs about ten photos from Mike: a full counter, a fridge shelf, a bag just unpacked, Dutch packaging)

**Status:** ready-for-human

- [ ] The photos stay out of the repository. Mike agrees which provider sees them.
- [ ] The server's vision model: foods found, missed and made up, amounts right and wrong, and how close the places are, as a point and as a box.
- [ ] The On-device Model on Mike's iPhone (iOS 27, through `@react-native-ai/apple`'s image prompts): the same counts, and the time per photo.
- [ ] A short table in Comments. Mike picked tight boxes in 01; this says which providers' boxes are tight enough to show, and when a photo stays plain. Mike decides whether the iPhone reads photos on the device; a yes becomes a ticket of its own.

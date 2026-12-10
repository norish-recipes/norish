# 04: Search unfolded

**What to build:** boards "Search · before typing", "Search · typing", "Search · results" and the two closed Search boards.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Before typing: Categories spans the width, Recent sits on the left, and Quick filters and Tags on the right (`discover.tsx`).
- [ ] The field sits bottom right with the scope chips right above it, never wider than the field, in every state, closed too.
- [ ] While typing, the field floats above the keyboard with a glass Close beside it, as normal search has. Matching recipes are on the left and "Narrow to" on the right.
- [ ] Results come in two columns under the existing sort and count (`recipe-results.tsx`).
- [ ] Filters stays beside the avatar.
- [ ] **Tests:** a Maestro flow on the Duo types, narrows and opens a result, closed and unfolded.

## Comments

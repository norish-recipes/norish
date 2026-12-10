# 04: Search unfolded

**What to build:** boards "Search · before typing", "Search · typing", "Search · results" and the two closed Search boards.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] Before typing: Categories spans the width, Recent sits on the left, and Quick filters and Tags on the right (`discover.tsx`).
- [x] The field sits bottom right with the scope chips right above it, never wider than the field, in every state, closed too.
- [x] While typing, the field floats above the keyboard with a glass Close beside it, as normal search has. Matching recipes are on the left and "Narrow to" on the right.
- [x] Results come in two columns under the existing sort and count (`recipe-results.tsx`).
- [x] Filters stays beside the avatar.
- [ ] **Tests:** a Maestro flow on the Duo types, narrows and opens a result, closed and unfolded.

## Comments

- Decided: iOS places the field, so its Duo frame is measured into `windowLayout().searchField`, and `columns` there holds the fold split (`components/fold-columns.tsx`). The RNS patch now spots the × with the keyboard up on the Duo, where iOS switches tabs before editing ends (changing it needs `expo prebuild --clean`).
- Boards: on the Duo the scope chips show before typing too, Categories comes before Recent, and the count sits beside the sort chip. Chips clip at the field's edge; the board's fade is not drawn.
- Tests box open: `maestro/duo-search.yaml` passes closed (3 of 3); unfolded was an agent-device walk with fold and unfold. `search-close-keyboard` fails on the Duo only because Maestro taps before the late keyboard is up; the normal-iPhone flows run in the final pass.

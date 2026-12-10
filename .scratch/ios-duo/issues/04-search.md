# 04: Search unfolded

**What to build:** boards "Search · before typing", "Search · typing", "Search · results" and the two closed Search boards.

**Blocked by:** 02

**Status:** done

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
- Review round 1: fixed 1, 2 (`searchFieldFloats`), 3 and 4 (a `FadeEdge` behind the chips, their end faded), 5 and 6 (every Search list ends from `searchListEnd`; iOS's safe area already clears the resting field's 72 pt), 7b (the field grows over the keyboard from AX Large; measured, as JS cannot read its frame), 9, 10 and 11 (waits before each keyboard-up ×; 4 of 4, `duo-search` 3 of 3).
- Not fixed: 7a held (chips follow a fold at once with the keyboard up). 8 does not reproduce: closed and unfolded, the side bar sits under the keyboard while typing, so a tab tap lands on the keyboard; the hardware-keyboard case needs a Simulator setting shared with another run, so it is untested.
- Gatekeeper: done with the Tests box open on purpose (Maestro closed only; unfolded walked with agent-device; normal-iPhone flows in the final pass). Rejected: the closed field sitting 8 pt off the board (iOS places it). Open: the patch treats any tab switch while the field is editing as the ×; not reachable by touch (the keyboard covers the tabs) but untested with a hardware keyboard.
- Review round 2: fixed the fade (redraws on its own size; no rows under the closed field with the keyboard up), FoldColumns (placed from its parent's padding, `at` required), the field growth (measured heights per font scale: 48 to AX Medium, 51, 61, 71⅓, 79) and the RNS patch (a tab switch is the × only with a software keyboard over 100 pt; the × still only lowers it closed and unfolded). The hardware-keyboard case stays untested: neither simctl nor agent-device connects one per device.

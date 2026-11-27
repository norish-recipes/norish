# 08: Household Shares

**What to build:** The Household Share itself: create, invite, accept, change, extend and end, with the household screen's lists on web and mobile. What is shared becomes visible in tickets 09 and 10. See the spec, "Household Shares", and ADR-0045.

**Blocked by:** 01

**Status:** ready-for-agent

**Canvas:** `.scratch/household-sharing/canvas.md` holds the design decisions; the boards are at https://claude.ai/artifact/EWsUTHkbYYyDgBTMASSecc.

- [ ] **Schema:** the sharing household, the receiving household, recipes and/or meal plan, the expiry policy and when it expires, the invite token's hash and when it expires, accepted and ended. A pair of households has at most one live share in each direction.
- [ ] **Invite:** the sharing household's admin creates the share and gets a link. The token is long and random, stored hashed, works once and is valid for 24 hours. Only the receiving household's admin can accept; a household can't accept its own invite. The expiry is counted from acceptance.
- [ ] **Under the Everyone policy** only the meal plan can be chosen.
- [ ] **Change and end:** the sharing household's admin changes what is shared, extends an expired share without a new acceptance, or ends it. The receiving household's admin can end it. Ended shares leave both lists.
- [ ] **Membership:** a household merged into another loses the shares it gave and received.
- [ ] **Realtime:** both households' channels hear every change.
- [ ] **Web and mobile:** "Shared with" and "Shared with us" on the household screen. Members see them; only admins act.
- [ ] **Tests:** accept by a member refused, accept twice refused, invite expiry, extend after expiry, merge drops shares.
- [ ] **E2E:** one household invites, another's admin accepts, both see the share, either ends it.

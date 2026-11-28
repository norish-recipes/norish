// @vitest-environment node
/** Household Shares (ADR-0045): an invite one household's admin makes and another's accepts. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  acceptHouseholdShare,
  changeHouseholdShare,
  createHouseholdShare,
  endHouseholdShare,
  extendHouseholdShare,
  getHouseholdsSharingWith,
  listAcceptedShares,
  listHouseholdShares,
  renewHouseholdShareInvite,
  viewHouseholdShareInvite,
} from "@norish/db/repositories/household-shares";
import {
  deleteAccount,
  getHouseholdIdForUser,
  joinHousehold,
  moveToHouseholdOfOne,
} from "@norish/db/repositories/households";
import { householdShares } from "@norish/db/schema";

import { createTestUser, getTestDb } from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const PAST = new Date(Date.now() - 1000);
const OPEN = { recipesFixed: false };
const EVERYONE = { recipesFixed: true };

describe("household shares", () => {
  const testBase = new RepositoryTestBase("test_household_shares");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    await testBase.beforeEachTest();
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function householdOf(userId: string) {
    return (await getHouseholdIdForUser(userId))!;
  }

  /** An invite from a new household's admin, with its token. */
  async function invite(what = { recipes: true, mealPlan: true, expiresIn: "1week" as const }) {
    const sharer = await createTestUser();
    const made = await createHouseholdShare(sharer.id, what, OPEN);

    if ("refused" in made) throw new Error(made.refused);

    return { sharer, share: made.share, token: made.token };
  }

  async function accepted() {
    const made = await invite();
    const receiver = await createTestUser();
    const outcome = await acceptHouseholdShare(receiver.id, made.token);

    if ("refused" in outcome) throw new Error(outcome.refused);

    return { ...made, receiver, share: outcome.share };
  }

  const setShare = (id: string, values: Partial<typeof householdShares.$inferInsert>) =>
    getTestDb().update(householdShares).set(values).where(eq(householdShares.id, id));

  it("stores the invite only as a hash, unaccepted, working for a day", async () => {
    const { share, token } = await invite();

    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(share.inviteTokenHash).not.toContain(token);
    expect(share.receivingHouseholdId).toBeNull();
    expect(share.inviteExpiresAt.getTime() - Date.now()).toBeGreaterThan(23 * 3600 * 1000);
  });

  it("lists the accepted shares a household gives or receives, never an invite or an ended one", async () => {
    const { share, sharer, receiver } = await accepted();
    const back = await createHouseholdShare(
      receiver.id,
      { recipes: true, mealPlan: false, expiresIn: "1week" },
      OPEN
    );
    const ended = await accepted();

    if ("refused" in back) throw new Error(back.refused);
    await setShare(ended.share.id, { endedAt: new Date() });
    const ids = async (userId: string) =>
      (await listAcceptedShares(await householdOf(userId))).map((row) => row.id);

    expect(await ids(sharer.id)).toEqual([share.id]);
    expect(await ids(receiver.id)).toEqual([share.id]);
    expect(await ids(ended.receiver.id)).toEqual([]);
  });

  it("refuses a member making a share", async () => {
    const admin = await createTestUser();
    const member = await createTestUser();

    await joinHousehold(member.id, { householdId: await householdOf(admin.id) });

    expect(
      await createHouseholdShare(
        member.id,
        { recipes: true, mealPlan: false, expiresIn: "1day" },
        OPEN
      )
    ).toEqual({ refused: "forbidden" });
  });

  it("counts the expiry from acceptance and makes the share live", async () => {
    const { share, sharer, receiver } = await accepted();
    const week = share.expiresAt!.getTime() - share.acceptedAt!.getTime();

    expect(week).toBe(7 * 24 * 3600 * 1000);
    expect(share.receivingHouseholdId).toBe(await householdOf(receiver.id));
    expect(await getHouseholdsSharingWith(await householdOf(receiver.id), "recipes")).toEqual([
      { id: await householdOf(sharer.id), name: expect.any(String), expiresAt: share.expiresAt },
    ]);
  });

  it("refuses a member accepting", async () => {
    const { token } = await invite();
    const admin = await createTestUser({ name: "Ada" });
    const member = await createTestUser();

    await joinHousehold(member.id, { householdId: await householdOf(admin.id) });

    expect(await acceptHouseholdShare(member.id, token)).toEqual({ refused: "not-admin" });
    // The member reads the admin's name as people see it, never as it is stored.
    expect(await viewHouseholdShareInvite(member.id, token)).toMatchObject({
      state: "open",
      adminName: "Ada",
    });
  });

  it("refuses accepting twice", async () => {
    const { token } = await accepted();
    const other = await createTestUser();

    expect(await acceptHouseholdShare(other.id, token)).toEqual({ refused: "used" });
  });

  it("refuses an expired invite, an unknown one and the household's own", async () => {
    const { share, token, sharer } = await invite();
    const reader = await createTestUser();

    expect(await acceptHouseholdShare(sharer.id, token)).toEqual({ refused: "own" });
    expect(await acceptHouseholdShare(reader.id, "not-a-token")).toEqual({ refused: "gone" });
    await setShare(share.id, { inviteExpiresAt: PAST });
    expect(await acceptHouseholdShare(reader.id, token)).toEqual({ refused: "expired" });
    expect(await viewHouseholdShareInvite(reader.id, token)).toEqual({
      state: "refused",
      refusal: "expired",
    });
  });

  it("refuses a second live share in the same direction", async () => {
    const { sharer, receiver } = await accepted();
    const again = await createHouseholdShare(
      sharer.id,
      {
        recipes: false,
        mealPlan: true,
        expiresIn: "forever",
      },
      OPEN
    );

    if ("refused" in again) throw new Error(again.refused);
    expect(await acceptHouseholdShare(receiver.id, again.token)).toEqual({ refused: "already" });
  });

  it("ends an expired share when a new one from the same household is accepted", async () => {
    const { share, sharer, receiver } = await accepted();

    await setShare(share.id, { expiresAt: PAST });
    const again = await createHouseholdShare(
      sharer.id,
      {
        recipes: true,
        mealPlan: false,
        expiresIn: "forever",
      },
      OPEN
    );

    if ("refused" in again) throw new Error(again.refused);
    const outcome = await acceptHouseholdShare(receiver.id, again.token);

    expect(outcome).toMatchObject({ ended: { id: share.id } });
    expect((await listHouseholdShares(await householdOf(receiver.id))).received).toHaveLength(1);
  });

  it("extends only an expired share, from now, without a new acceptance", async () => {
    const { share, sharer, receiver } = await accepted();
    const ref = { id: share.id, version: share.version };

    expect(
      await extendHouseholdShare(
        sharer.id,
        ref,
        {
          expiresIn: "1day",
          recipes: true,
          mealPlan: true,
        },
        OPEN
      )
    ).toEqual({ refused: "stale" });
    await setShare(share.id, { expiresAt: PAST });
    const receivingId = await householdOf(receiver.id);

    expect(await getHouseholdsSharingWith(receivingId, "mealPlan")).toEqual([]);
    const extended = await extendHouseholdShare(
      sharer.id,
      ref,
      {
        expiresIn: "1day",
        recipes: true,
        mealPlan: true,
      },
      OPEN
    );

    expect(extended).toMatchObject({
      share: { expiryPolicy: "1day", acceptedAt: share.acceptedAt },
    });
    expect(await getHouseholdsSharingWith(receivingId, "mealPlan")).toHaveLength(1);
  });

  it("lets the sharing admin change what is shared, and either admin end it", async () => {
    const { share, sharer, receiver } = await accepted();
    const changed = await changeHouseholdShare(
      sharer.id,
      { id: share.id, version: share.version },
      { recipes: false, mealPlan: true },
      OPEN
    );

    if ("refused" in changed) throw new Error(changed.refused);
    const receivingId = await householdOf(receiver.id);

    expect(await getHouseholdsSharingWith(receivingId, "recipes")).toEqual([]);
    expect(
      await changeHouseholdShare(
        receiver.id,
        { id: share.id, version: changed.share.version },
        { recipes: true, mealPlan: true },
        OPEN
      )
    ).toEqual({ refused: "stale" });
    expect(
      await endHouseholdShare(receiver.id, { id: share.id, version: changed.share.version })
    ).toHaveProperty("share.endedAt");
    expect(await listHouseholdShares(receivingId)).toEqual({ given: [], received: [] });
    expect(await listHouseholdShares(await householdOf(sharer.id))).toEqual({
      given: [],
      received: [],
    });
  });

  it("never changes recipes under the Everyone policy, and still opens something", async () => {
    const sharer = await createTestUser();
    const made = await createHouseholdShare(
      sharer.id,
      { recipes: true, mealPlan: true, expiresIn: "1week" },
      EVERYONE
    );

    expect(made).toMatchObject({ share: { recipes: false, mealPlan: true } });
    expect(
      await createHouseholdShare(
        sharer.id,
        { recipes: true, mealPlan: false, expiresIn: "1week" },
        EVERYONE
      )
    ).toEqual({ refused: "empty" });
    if ("refused" in made) throw new Error(made.refused);
    const receiver = await createTestUser();
    const outcome = await acceptHouseholdShare(receiver.id, made.token);

    if ("refused" in outcome) throw new Error(outcome.refused);
    const ref = { id: made.share.id, version: outcome.share.version };

    expect(
      await changeHouseholdShare(sharer.id, ref, { recipes: true, mealPlan: false }, EVERYONE)
    ).toEqual({ refused: "empty" });
    expect(
      await changeHouseholdShare(
        sharer.id,
        { ...ref, version: ref.version + 1 },
        { recipes: true, mealPlan: false },
        EVERYONE
      )
    ).toEqual({ refused: "stale" });
    expect(
      await changeHouseholdShare(sharer.id, ref, { recipes: true, mealPlan: true }, EVERYONE)
    ).toMatchObject({ share: { recipes: false, mealPlan: true } });
  });

  it("accepts an invite with recipes made before a switch to Everyone as it was made", async () => {
    const { share } = await accepted();

    expect(share).toMatchObject({ recipes: true, mealPlan: true });
  });

  it("keeps a stored recipes share's recipes under Everyone, and lets them change after", async () => {
    const { share, sharer } = await accepted();
    const changed = await changeHouseholdShare(
      sharer.id,
      { id: share.id, version: share.version },
      { recipes: false, mealPlan: false },
      EVERYONE
    );

    expect(changed).toMatchObject({ share: { recipes: true, mealPlan: false } });
    if ("refused" in changed) throw new Error(changed.refused);
    await setShare(share.id, { expiresAt: PAST });
    const extended = await extendHouseholdShare(
      sharer.id,
      { id: share.id, version: changed.share.version },
      { expiresIn: "1day", recipes: false, mealPlan: true },
      EVERYONE
    );

    expect(extended).toMatchObject({ share: { recipes: true, mealPlan: true } });
    if ("refused" in extended) throw new Error(extended.refused);
    expect(
      await changeHouseholdShare(
        sharer.id,
        { id: share.id, version: extended.share.version },
        { recipes: false, mealPlan: true },
        OPEN
      )
    ).toMatchObject({ share: { recipes: false, mealPlan: true } });
  });

  it("refuses changing or extending an invite nobody accepted yet", async () => {
    const { share, sharer, token } = await invite();
    const ref = { id: share.id, version: share.version };

    expect(
      await changeHouseholdShare(sharer.id, ref, { recipes: false, mealPlan: true }, OPEN)
    ).toEqual({ refused: "stale" });
    expect(
      await extendHouseholdShare(
        sharer.id,
        ref,
        { expiresIn: "1day", recipes: false, mealPlan: true },
        OPEN
      )
    ).toEqual({ refused: "stale" });
    const reader = await createTestUser();

    expect(await acceptHouseholdShare(reader.id, token)).toMatchObject({
      share: { recipes: true, mealPlan: true },
    });
  });

  it("renews an invite: the old link stops working", async () => {
    const { share, sharer, token } = await invite();
    const renewed = await renewHouseholdShareInvite(sharer.id, {
      id: share.id,
      version: share.version,
    });

    if ("refused" in renewed) throw new Error(renewed.refused);
    const reader = await createTestUser();

    expect(await acceptHouseholdShare(reader.id, token)).toEqual({ refused: "gone" });
    expect(await acceptHouseholdShare(reader.id, renewed.token)).toHaveProperty("share");
  });

  it("drops the shares a merged household gave and received", async () => {
    const { sharer, receiver, share } = await accepted();
    const host = await createTestUser();
    const joined = await joinHousehold(receiver.id, { householdId: await householdOf(host.id) });

    expect(joined).toMatchObject({ removedShares: [{ id: share.id }] });
    expect(await listHouseholdShares(await householdOf(sharer.id))).toEqual({
      given: [],
      received: [],
    });
  });

  it("keeps the shares when a member leaves, and drops them when the household is erased", async () => {
    const { sharer, share } = await accepted();
    const member = await createTestUser();

    const sharingId = await householdOf(sharer.id);

    await joinHousehold(member.id, { householdId: sharingId });
    await moveToHouseholdOfOne(sharingId, member.id, "Elsewhere");
    expect((await listHouseholdShares(await householdOf(sharer.id))).given).toHaveLength(1);
    expect(await deleteAccount(sharer.id)).toMatchObject({ removedShares: [{ id: share.id }] });
  });
});

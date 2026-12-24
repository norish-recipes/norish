import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PermissionsData } from "@norish/shared-react/reader";
import { createTestQueryClient } from "@norish/shared-react/platform/testing";
import {
  normalizePermissionsData,
  selectAllows,
  selectEntryRights,
  selectRights,
  usePermissions,
  useRights,
} from "@norish/shared-react/reader";

import { answerRead, keyOf, resetTRPCFake } from "../../trpc/testing";
import { readerWrapper } from "./test-utils";

const PERMISSIONS_KEY = keyOf("permissions.get");

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const HOUSEHOLD_POLICY: PermissionsData = {
  recipePolicy: { view: "everyone", edit: "household", delete: "household" },
  isAIEnabled: true,
  canReadPhotos: false,
  canReadPhrases: false,
  canTranscribe: false,
  canDrawImages: false,
  householdId: "readers-household",
  recipeSharers: [],
  planSharers: [],
  isServerAdmin: false,
};

describe("permission selectors", () => {
  it("normalizes undefined permission data to conservative defaults", () => {
    expect(normalizePermissionsData(undefined)).toEqual({
      recipePolicy: { view: "household", edit: "household", delete: "household" },
      isAIEnabled: false,
      canReadPhotos: false,
      canReadPhrases: false,
      canTranscribe: false,
      canDrawImages: false,
      householdId: null,
      recipeSharers: [],
      planSharers: [],
      isServerAdmin: false,
    });
  });

  it("decides by the row's household, as the server does", () => {
    const permissions = normalizePermissionsData(HOUSEHOLD_POLICY);

    expect(selectAllows(permissions, "delete", "readers-household")).toBe(true);
    expect(selectAllows(permissions, "delete", "another-household")).toBe(false);
    expect(
      selectAllows(
        { ...permissions, recipePolicy: { ...permissions.recipePolicy, delete: "everyone" } },
        "delete",
        "another-household"
      )
    ).toBe(true);
  });

  it("allows nothing before the server has named the reader's household", () => {
    const permissions = normalizePermissionsData({ ...HOUSEHOLD_POLICY, householdId: null });

    expect(selectAllows(permissions, "delete", "readers-household")).toBe(false);
  });

  it("views a sharing household's rows, and marks them shared from it", () => {
    const smiths = { id: "smiths", name: "The Smiths", expiresAt: null };
    const permissions = normalizePermissionsData({
      ...HOUSEHOLD_POLICY,
      recipePolicy: { view: "household", edit: "household", delete: "household" },
      recipeSharers: [smiths],
    });

    expect(selectAllows(permissions, "view", "smiths")).toBe(true);
    expect(selectAllows(permissions, "use", "smiths")).toBe(false);
    expect(selectAllows(permissions, "edit", "smiths")).toBe(false);
    expect(selectRights(permissions, "smiths").sharedFrom).toEqual(smiths);
    expect(selectRights(permissions, "readers-household").sharedFrom).toBeNull();
    expect(selectRights(permissions, "another-household").sharedFrom).toBeNull();
  });

  it("marks nothing shared under the Everyone policy", () => {
    const permissions = normalizePermissionsData(HOUSEHOLD_POLICY);

    expect(selectRights(permissions, "another-household").sharedFrom).toBeNull();
  });

  it("keeps every sharer the server listed, whatever the device clock says", () => {
    const permissions = normalizePermissionsData({
      ...HOUSEHOLD_POLICY,
      recipePolicy: { view: "household", edit: "household", delete: "household" },
      recipeSharers: [
        { id: "smiths", name: "The Smiths", expiresAt: new Date(Date.now() - 1000) },
        { id: "joneses", name: "The Joneses", expiresAt: new Date(Date.now() + 60_000) },
      ],
    });

    expect(permissions.recipeSharers.map((sharer) => sharer.id)).toEqual(["smiths", "joneses"]);
    expect(selectAllows(permissions, "view", "smiths")).toBe(true);
  });

  it("gives a server admin nothing past the policy", () => {
    const permissions = normalizePermissionsData({ ...HOUSEHOLD_POLICY, isServerAdmin: true });

    expect(selectAllows(permissions, "delete", "another-household")).toBe(false);
  });
});

beforeEach(() => resetTRPCFake());

describe("usePermissions", () => {
  it("answers with the defaults until the server has, then with the server's", async () => {
    const { result } = renderHook(() => usePermissions((p) => p.isAIEnabled), {
      wrapper: readerWrapper(createTestQueryClient()),
    });

    expect(result.current).toBe(false);
    act(() => answerRead("permissions.get", HOUSEHOLD_POLICY));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("doesn't render a reader of one permission when another changes", async () => {
    const queryClient = createTestQueryClient();

    queryClient.setQueryData(PERMISSIONS_KEY, HOUSEHOLD_POLICY);
    let renders = 0;

    const { result } = renderHook(
      () => {
        renders += 1;

        return usePermissions((p) => p.isServerAdmin);
      },
      { wrapper: readerWrapper(queryClient) }
    );
    const before = renders;

    act(() => {
      queryClient.setQueryData(PERMISSIONS_KEY, { ...HOUSEHOLD_POLICY, isAIEnabled: false });
    });
    // TanStack tells its readers a task later.
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(result.current).toBe(false);
    expect(renders).toBe(before);
  });
});

describe("rights", () => {
  const SHARED: PermissionsData = {
    ...HOUSEHOLD_POLICY,
    recipePolicy: { view: "household", edit: "household", delete: "household" },
    recipeSharers: [{ id: "smiths", name: "The Smiths", expiresAt: null }],
  };
  const NONE = {
    canView: false,
    canUse: false,
    canEdit: false,
    canDelete: false,
    sharedFrom: null,
    listed: false,
    readOnly: false,
  };

  it("allows nothing while the permissions are not read", () => {
    expect(selectRights(undefined, "readers-household")).toEqual(NONE);
  });

  it("never takes a household missing from the sharers for the reader's own", () => {
    expect(selectRights(normalizePermissionsData(SHARED), "joneses")).toEqual(NONE);
  });

  it("gives the reader's own recipe every right", () => {
    expect(selectRights(normalizePermissionsData(SHARED), "readers-household")).toEqual({
      canView: true,
      canUse: true,
      canEdit: true,
      canDelete: true,
      sharedFrom: null,
      listed: true,
      readOnly: false,
    });
  });

  it("reads a shared recipe and names its household, nothing more", () => {
    expect(selectRights(normalizePermissionsData(SHARED), "smiths")).toEqual({
      ...NONE,
      canView: true,
      sharedFrom: SHARED.recipeSharers[0],
      listed: true,
    });
  });

  it("names the household of a shared plan on its recipes, nothing more", () => {
    const joneses = { id: "joneses", name: "The Joneses", expiresAt: null };
    const plan = normalizePermissionsData({ ...SHARED, planSharers: [joneses] });

    // A recipe only a shared plan shows lists nowhere.
    expect(selectRights(plan, "joneses")).toEqual({
      ...NONE,
      canView: true,
      sharedFrom: joneses,
    });
  });
});

describe("plan entry rights", () => {
  const joneses = { id: "joneses", name: "The Joneses", expiresAt: null };
  const access = normalizePermissionsData({
    ...HOUSEHOLD_POLICY,
    // Even the Everyone policy never opens another household's plan to changes.
    recipePolicy: { view: "everyone", edit: "everyone", delete: "everyone" },
    planSharers: [joneses],
  });

  it("changes nothing while the permissions are not read", () => {
    expect(selectEntryRights(undefined, "readers-household")).toEqual({
      canChange: false,
      sharedFrom: null,
    });
  });

  it("changes the reader's own entries only, and names a shared plan's household", () => {
    expect(selectEntryRights(access, "readers-household")).toEqual({
      canChange: true,
      sharedFrom: null,
    });
    expect(selectEntryRights(access, "joneses")).toEqual({ canChange: false, sharedFrom: joneses });
    expect(selectEntryRights(access, "strangers")).toEqual({ canChange: false, sharedFrom: null });
  });
});

describe("useRights", () => {
  it("decides by the policy and the row's household", async () => {
    const { result } = renderHook(() => useRights(), {
      wrapper: readerWrapper(createTestQueryClient()),
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.of({ householdId: "readers-household" }).canUse).toBe(false);

    act(() => answerRead("permissions.get", HOUSEHOLD_POLICY));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.of({ householdId: "another-household" }).canUse).toBe(true);
    expect(result.current.of({ householdId: "another-household" }).canEdit).toBe(false);
    expect(result.current.of({ householdId: "readers-household" }).canDelete).toBe(true);
  });
});

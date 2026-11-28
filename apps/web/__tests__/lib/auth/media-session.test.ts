// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const readSessionPrincipal = vi.hoisted(() => vi.fn());
const canAccessResource = vi.hoisted(() => vi.fn());
const getCachedHouseholdForUser = vi.hoisted(() => vi.fn());

vi.mock("@norish/auth/session", () => ({ readSessionPrincipal }));
vi.mock("@norish/auth/permissions", () => ({ canAccessResource }));
vi.mock("@norish/shared-server/cache/household", () => ({ getCachedHouseholdForUser }));

const { refuseUnlessViewer } = await import("@/lib/auth/media-session");

describe("refuseUnlessViewer", () => {
  const req = new Request("http://norish.test/recipes/x/a.jpg");
  const owner = async () => "owner-household";

  beforeEach(() => {
    readSessionPrincipal.mockResolvedValue({ userId: "reader-id" });
    getCachedHouseholdForUser.mockResolvedValue({
      id: "household-1",
      users: [{ id: "reader-id" }],
    });
    canAccessResource.mockResolvedValue(false);
  });

  it("answers a reader without a session as if the file were missing", async () => {
    readSessionPrincipal.mockResolvedValue(null);

    const refused = await refuseUnlessViewer(req, owner);

    expect(refused?.status).toBe(404);
    expect(refused?.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers a signed-in reader who may not open the recipe as if the file were missing", async () => {
    const refused = await refuseUnlessViewer(req, owner);

    expect(canAccessResource).toHaveBeenCalledWith("view", "household-1", "owner-household");
    expect(refused?.status).toBe(404);
  });

  it("serves a reader the permission policy lets in", async () => {
    canAccessResource.mockResolvedValueOnce(true);
    expect(await refuseUnlessViewer(req, owner)).toBeNull();
  });

  it("asks a server admin the same as anyone else", async () => {
    readSessionPrincipal.mockResolvedValue({ userId: "admin-id", isServerAdmin: true });

    expect((await refuseUnlessViewer(req, owner))?.status).toBe(404);
  });

  it("serves a file whose row is missing only to the account that uploaded it", async () => {
    const missing = async () => null;

    expect(await refuseUnlessViewer(req, missing, async () => "reader-id")).toBeNull();
    expect((await refuseUnlessViewer(req, missing, async () => "uploader-id"))?.status).toBe(404);
    expect((await refuseUnlessViewer(req, missing))?.status).toBe(404);
    expect(canAccessResource).not.toHaveBeenCalled();
  });

  it("serves a recipe's file to a household its own check lets in, as a shared plan's", async () => {
    const mayView = vi.fn(async (householdId: string) => householdId === "household-1");

    expect(await refuseUnlessViewer(req, owner, undefined, mayView)).toBeNull();
    expect(mayView).toHaveBeenCalledWith("household-1", "owner-household");
    expect(canAccessResource).not.toHaveBeenCalled();
    mayView.mockResolvedValue(false);
    expect((await refuseUnlessViewer(req, owner, undefined, mayView))?.status).toBe(404);
  });
});

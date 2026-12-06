// @vitest-environment node

import { GET as getRecipeMedia } from "@/app/(app)/recipes/[id]/[filename]/route";
import { GET as getSharedCoverMedia } from "@/app/share/[token]/cover/[filename]/route";
import { GET as getSharedRecipeMedia } from "@/app/share/[token]/media/[filename]/route";
import { GET as getSharedCookbookRecipeMedia } from "@/app/share/[token]/recipes/[recipeId]/media/[filename]/route";
import { GET as getSharedStepMedia } from "@/app/share/[token]/steps/[filename]/route";
import { beforeEach, describe, expect, it, vi } from "vitest";

const statMock = vi.hoisted(() => vi.fn());
const readFileMock = vi.hoisted(() => vi.fn());
const getActiveShareLinkByTokenMock = vi.hoisted(() => vi.fn());
const resolveSharedRecipeIdMock = vi.hoisted(() => vi.fn());
const getSharedCoverFilenameMock = vi.hoisted(() => vi.fn());
const readSessionPrincipal = vi.hoisted(() => vi.fn());
const recipeHousehold = vi.hoisted(() => vi.fn());
const canAccessResource = vi.hoisted(() => vi.fn());

vi.mock("@norish/auth/session", () => ({ readSessionPrincipal }));
vi.mock("@norish/auth/permissions", () => ({
  canAccessResource,
  // The real rule's view, over `canAccessResource`: a recipe it refuses is left out.
  recipeAccessOf: async (action: string, reader: string, households: Map<string, string>) =>
    new Map(
      (
        await Promise.all(
          [...households].map(
            async ([id, row]) => [id, await canAccessResource(action, reader, row)] as const
          )
        )
      ).filter(([, allowed]) => allowed)
    ),
}));
vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeHouseholdIds: async (ids: string[]) =>
    new Map(ids.map((id) => [id, recipeHousehold()] as const)),
}));
vi.mock("@norish/shared-server/cache/household", () => ({
  getCachedHouseholdForUser: async () => ({ id: "household-1", users: [] }),
}));

vi.mock("node:fs/promises", () => ({
  default: {
    stat: statMock,
    readFile: readFileMock,
  },
}));

vi.mock("@norish/db/repositories/share-links", () => ({
  getActiveShareLinkByToken: getActiveShareLinkByTokenMock,
  resolveSharedRecipeId: resolveSharedRecipeIdMock,
  getSharedCoverFilename: getSharedCoverFilenameMock,
}));

describe("recipe media share access", () => {
  const recipeId = "123e4567-e89b-12d3-a456-426614174000";

  beforeEach(() => {
    statMock.mockResolvedValue({ size: 12 });
    readFileMock.mockResolvedValue(Buffer.from("file-bytes"));
    resolveSharedRecipeIdMock.mockImplementation(
      async (share: { recipeId: string | null }, asked: string | null) =>
        asked === null ? share.recipeId : null
    );
  });

  it("serves shared recipe media anonymously with no-store cache headers", async () => {
    getActiveShareLinkByTokenMock.mockResolvedValue({ id: "share-1", recipeId });

    const response = await getSharedRecipeMedia(
      new Request("http://localhost/share/public-token/media/cover.jpg"),
      { params: Promise.resolve({ token: "public-token", filename: "cover.jpg" }) }
    );

    expect(response.status).toBe(200);
    expect(getActiveShareLinkByTokenMock).toHaveBeenCalledWith("public-token", {
      touchLastAccessedAt: true,
    });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns not found for invalid shared media tokens", async () => {
    getActiveShareLinkByTokenMock.mockResolvedValue(null);

    const response = await getSharedRecipeMedia(
      new Request("http://localhost/share/bad-token/media/cover.jpg"),
      {
        params: Promise.resolve({ token: "bad-token", filename: "cover.jpg" }),
      }
    );

    expect(response.status).toBe(404);
  });

  it("serves shared step media anonymously with no-store cache headers", async () => {
    getActiveShareLinkByTokenMock.mockResolvedValue({ id: "share-1", recipeId });

    const response = await getSharedStepMedia(
      new Request("http://localhost/share/public-token/steps/step.jpg"),
      { params: Promise.resolve({ token: "public-token", filename: "step.jpg" }) }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("a cookbook link's media", () => {
  const cookbookShare = { id: "share-2", recipeId: null, cookbookId: "cookbook-1" };
  const recipeId = "123e4567-e89b-12d3-a456-426614174002";
  const recipeMedia = () =>
    getSharedCookbookRecipeMedia(
      new Request(`http://localhost/share/book-token/recipes/${recipeId}/media/cover.jpg`),
      { params: Promise.resolve({ token: "book-token", recipeId, filename: "cover.jpg" }) }
    );

  beforeEach(() => {
    statMock.mockResolvedValue({ size: 12 });
    readFileMock.mockResolvedValue(Buffer.from("file-bytes"));
    getActiveShareLinkByTokenMock.mockResolvedValue(cookbookShare);
    getSharedCoverFilenameMock.mockResolvedValue("cover.jpg");
  });

  it("serves a recipe in the cookbook now, asked by its id", async () => {
    resolveSharedRecipeIdMock.mockResolvedValueOnce(recipeId);

    const response = await recipeMedia();

    expect(response.status).toBe(200);
    expect(resolveSharedRecipeIdMock).toHaveBeenCalledWith(cookbookShare, recipeId);
  });

  it("is not found for a recipe the cookbook no longer holds", async () => {
    resolveSharedRecipeIdMock.mockResolvedValueOnce(null);

    expect((await recipeMedia()).status).toBe(404);
  });

  it("serves the cookbook's cover, and none through a recipe's link", async () => {
    const cover = () =>
      getSharedCoverMedia(new Request("http://localhost/share/book-token/cover/cover.jpg"), {
        params: Promise.resolve({ token: "book-token", filename: "cover.jpg" }),
      });

    expect((await cover()).status).toBe(200);

    getActiveShareLinkByTokenMock.mockResolvedValueOnce({
      id: "share-1",
      recipeId,
      cookbookId: null,
    });

    expect((await cover()).status).toBe(404);
  });

  it("serves only the cover the cookbook shows now, not another file in its folder", async () => {
    const response = await getSharedCoverMedia(
      new Request("http://localhost/share/book-token/cover/old-cover.jpg"),
      { params: Promise.resolve({ token: "book-token", filename: "old-cover.jpg" }) }
    );

    expect(response.status).toBe(404);
    expect(getSharedCoverFilenameMock).toHaveBeenCalledWith(cookbookShare);
  });
});

describe("a signed-in reader's recipe media", () => {
  const recipeId = "123e4567-e89b-12d3-a456-426614174000";
  const request = () =>
    getRecipeMedia(new Request(`http://localhost/recipes/${recipeId}/cover.jpg`), {
      params: Promise.resolve({ id: recipeId, filename: "cover.jpg" }),
    });

  beforeEach(() => {
    statMock.mockResolvedValue({ size: 12 });
    readFileMock.mockResolvedValue(Buffer.from("file-bytes"));
    recipeHousehold.mockReturnValue("owner-1");
  });

  it("is served, privately cached, to a reader who may open the recipe", async () => {
    readSessionPrincipal.mockResolvedValueOnce({ userId: "user-1", token: "token" });
    canAccessResource.mockResolvedValueOnce(true);

    const response = await request();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });

  it("serves an original M4V file as a video", async () => {
    readSessionPrincipal.mockResolvedValueOnce({ userId: "user-1", token: "token" });
    canAccessResource.mockResolvedValueOnce(true);

    const response = await getRecipeMedia(
      new Request(`http://localhost/recipes/${recipeId}/video-1.m4v`),
      { params: Promise.resolve({ id: recipeId, filename: "video-1.m4v" }) }
    );

    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(response.headers.get("Accept-Ranges")).toBe("bytes");
    expect(await response.text()).toBe("file-bytes");
  });

  it("is answered like a missing file to a signed-in reader who may not open the recipe", async () => {
    readSessionPrincipal.mockResolvedValueOnce({ userId: "user-2", token: "token" });
    canAccessResource.mockResolvedValueOnce(false);

    const response = await request();

    expect(response.status).toBe(404);
    expect(readFileMock).not.toHaveBeenCalled();
  });

  it("is answered like a missing file without one, uncached, reading nothing", async () => {
    readSessionPrincipal.mockResolvedValueOnce(null);

    const response = await request();

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(readFileMock).not.toHaveBeenCalled();
  });

  it("is not found under another spelling of the id, even to a reader who may open it", async () => {
    readSessionPrincipal.mockResolvedValueOnce({ userId: "user-1", token: "token" });
    canAccessResource.mockResolvedValueOnce(true);

    const upper = recipeId.toUpperCase();
    const response = await getRecipeMedia(
      new Request(`http://localhost/recipes/${upper}/cover.jpg`),
      { params: Promise.resolve({ id: upper, filename: "cover.jpg" }) }
    );

    expect(response.status).toBe(404);
    expect(readFileMock).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useHearClip } from "../use-hear-clip";

const mutate = vi.hoisted(() => vi.fn());

vi.mock("../../trpc", () => ({ useTRPCClient: () => ({ speech: { hear: { mutate } } }) }));

it("sends the clip and its language, and answers null where it failed", async () => {
  const hear = renderHook(() => useHearClip()).result.current;

  mutate.mockResolvedValueOnce("milk");
  await expect(hear(new Blob(["sound"]), "nl")).resolves.toBe("milk");
  const form = mutate.mock.calls[0]![0] as FormData;

  expect(form.get("locale")).toBe("nl");
  expect(form.get("clip")).toBeInstanceOf(Blob);

  mutate.mockRejectedValueOnce(new Error("No"));
  await expect(hear(new Blob(["sound"]), "nl")).resolves.toBeNull();
});

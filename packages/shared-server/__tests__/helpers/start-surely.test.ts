// @vitest-environment node
import { expect, it, vi } from "vitest";

import { startSurely } from "./valkey";

const unbound = () =>
  new Error("Timed out after 30000ms while waiting for container ports to be bound to the host");

it("starts again where the ports weren't bound in time, and only then", async () => {
  const start = vi.fn().mockRejectedValueOnce(unbound()).mockResolvedValueOnce("started");

  await expect(startSurely(start)).resolves.toBe("started");
  expect(start).toHaveBeenCalledTimes(2);

  const refused = vi.fn().mockRejectedValue(new Error("no such image"));

  await expect(startSurely(refused)).rejects.toThrow("no such image");
  expect(refused).toHaveBeenCalledOnce();

  const stuck = vi.fn().mockRejectedValue(unbound());

  await expect(startSurely(stuck)).rejects.toThrow("ports to be bound");
  expect(stuck).toHaveBeenCalledTimes(3);
});

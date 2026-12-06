// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("expo-image", () => ({ Image: () => null }));
// HeroUI's avatar as its primitive behaves: the initial shows only while the status is "error",
// and an image that unmounts leaves a "loaded" status behind.
vi.mock("heroui-native", async () => {
  const { createContext, useContext, useEffect, useState } = await import("react");
  type Status = { status: string; set: (status: string) => void };
  const Context = createContext<Status>({ status: "error", set: () => {} });
  const Avatar = Object.assign(
    ({ children }: { children?: ReactNode }) => {
      const [status, set] = useState("error");

      return <Context.Provider value={{ status, set }}>{children}</Context.Provider>;
    },
    {
      Image: () => {
        const { status, set } = useContext(Context);

        useEffect(() => set("loading"), [set]);

        return status === "error" ? null : (
          <button data-testid="photo" type="button" onClick={() => set("loaded")} />
        );
      },
      Fallback: ({ children }: { children?: ReactNode }) =>
        useContext(Context).status === "error" ? <span>{children}</span> : null,
    }
  );

  return { Avatar };
});

const { UserAvatar } = await import("@/components/user-avatar");

const avatar = (source: { uri: string } | null) => (
  <UserAvatar initialClassName="" name="ada" className="" source={source} />
);

describe("UserAvatar", () => {
  it("falls back to the initial once the photo it showed is removed", () => {
    const { rerender } = render(avatar({ uri: "https://x/a.png" }));

    act(() => screen.getByTestId("photo").click());
    expect(screen.queryByText("A")).toBeNull();

    rerender(avatar(null));
    expect(screen.getByText("A")).toBeTruthy();
  });
});

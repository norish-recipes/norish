// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  copy: vi.fn<(value: string) => Promise<void>>(),
  announce: vi.fn(),
  haptic: vi.fn(),
  toast: vi.fn(),
  share: vi.fn(),
}));

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Pressable: ({
    children,
    testID,
    onPress,
  }: {
    children?: ReactNode;
    testID?: string;
    onPress: () => void;
  }) => (
    <button data-testid={testID} type="button" onClick={onPress}>
      {children}
    </button>
  ),
  AccessibilityInfo: { announceForAccessibility: spies.announce },
  Share: { share: spies.share },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div> },
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: spies.copy }));
vi.mock("@/lib/haptics", () => ({ lightImpact: spies.haptic }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/motion/pop-on-change", () => ({ usePopOnChange: () => ({}) }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "grey" }));
vi.mock("@/components/icon", () => ({
  Ionicons: ({ name }: { name: string }) => <i data-testid="glyph" data-name={name} />,
}));
vi.mock("@/components/icon-button", () => ({
  iconCircle: () => "",
  IconButton: ({ testID, onPress }: { testID: string; onPress: () => void }) => (
    <button data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/components/sheet-input", () => ({
  SheetInput: ({ value, testID }: { value: string; testID: string }) => (
    <input readOnly data-testid={testID} value={value} />
  ),
}));
vi.mock("@norish/shared-react/platform", () => ({
  usePlatform: () => ({ toast: { show: spies.toast } }),
}));

const { CopyField } = await import("@/components/copy-field");

const field = () => (
  <CopyField copied="done.copied" label="Copy key" testID="key" value="sk-secret" />
);
const glyph = () => screen.getByTestId("glyph").getAttribute("data-name");

describe("CopyField", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    spies.copy.mockResolvedValue();
  });
  afterEach(() => vi.useRealTimers());

  it("copies the value, swaps the icon for a check for a moment and says so without a toast", async () => {
    render(field());
    expect(glyph()).toBe("copy-outline");

    await act(async () => fireEvent.click(screen.getByTestId("key-copy")));

    expect(spies.copy).toHaveBeenCalledWith("sk-secret");
    expect(spies.haptic).toHaveBeenCalledOnce();
    expect(spies.announce).toHaveBeenCalledWith("done.copied");
    expect(spies.toast).not.toHaveBeenCalled();
    expect(glyph()).toBe("checkmark");

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(glyph()).toBe("copy-outline");
  });

  it("toasts the failure and keeps the copy icon when the clipboard refuses", async () => {
    spies.copy.mockRejectedValue(new Error("no clipboard"));
    render(field());

    await act(async () => fireEvent.click(screen.getByTestId("key-copy")));

    expect(spies.toast).toHaveBeenCalledWith({
      severity: "danger",
      title: "common.errors.operationFailed",
    });
    expect(spies.announce).not.toHaveBeenCalled();
    expect(glyph()).toBe("copy-outline");
  });

  it("offers sharing a link beside the copy, and nothing more for a value that is not one", () => {
    render(
      <CopyField link copied="done.copied" label="Copy link" testID="url" value="https://x/s/t" />
    );

    fireEvent.click(screen.getByTestId("url-share"));
    expect(spies.share).toHaveBeenCalledWith({ url: "https://x/s/t" });

    render(field());
    expect(screen.queryByTestId("key-share")).toBeNull();
  });
});

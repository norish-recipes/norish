// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };

const native = vi.hoisted(() => ({ share: vi.fn(), os: "android" }));

vi.mock("react-native", () => ({
  View: ({ children }: Props) => <div>{children}</div>,
  Pressable: ({ children }: Props) => <div>{children}</div>,
  Share: { share: native.share },
  Platform: {
    get OS() {
      return native.os;
    },
  },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: Props) => <div>{children}</div> },
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/icon-button", () => ({
  iconCircle: () => "",
  IconButton: ({ testID, onPress }: Props) => <button data-testid={testID} onClick={onPress} />,
}));
vi.mock("@/components/sheet-input", () => ({ SheetInput: () => null }));
vi.mock("@/hooks/use-copy-to-clipboard", () => ({
  useCopyToClipboard: () => ({ copy: vi.fn(), copied: null }),
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "" }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/motion/pop-on-change", () => ({ usePopOnChange: () => ({}) }));

const { CopyField } = await import("@/components/copy-field");
const URL = "https://norish.example/share/abc";

function shareLink() {
  render(<CopyField link copied="copied" label="Copy" testID="link" value={URL} />);
  fireEvent.click(screen.getByTestId("link-share"));
}

describe("a link's share circle", () => {
  beforeEach(() => native.share.mockReset().mockResolvedValue({}));

  it("hands the link on as the message on Android, where url is not read", () => {
    native.os = "android";
    shareLink();

    expect(native.share).toHaveBeenCalledWith({ message: URL });
  });

  it("hands the link on as a url on iOS", () => {
    native.os = "ios";
    shareLink();

    expect(native.share).toHaveBeenCalledWith({ url: URL });
  });
});

import { LanguageMenuItem } from "@/components/navbar/language-menu-item";
import { Button, Dropdown } from "@heroui/react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

const changeLocale = vi.hoisted(() => vi.fn());
const enabledLocales = vi.hoisted(() => ({ value: [] as { code: string; name: string }[] }));
const busy = vi.hoisted(() => ({ isChanging: false, isLoading: false }));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/use-is-mobile", () => ({ useIsMobile: () => false }));

vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ locale: "en", changeLocale, isChanging: busy.isChanging }),
}));

vi.mock("@norish/shared-react/config", () => ({
  useLocaleConfigQuery: () => ({
    enabledLocales: enabledLocales.value,
    isLoading: busy.isLoading,
  }),
}));

function renderMenu() {
  render(
    <Dropdown defaultOpen>
      <Button>menu</Button>
      <Dropdown.Popover>
        <Dropdown.Menu aria-label="User menu">
          <LanguageMenuItem />
          <Dropdown.Item id="settings">settings</Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

describe("LanguageMenuItem", () => {
  beforeEach(() => {
    changeLocale.mockClear();
    busy.isChanging = busy.isLoading = false;
    enabledLocales.value = [
      { code: "en", name: "English" },
      { code: "fr", name: "Français" },
      { code: "nl", name: "Nederlands" },
    ];
  });

  it("lists the enabled languages and changes to the chosen one only", async () => {
    const user = userEvent.setup();

    renderMenu();
    await user.click(screen.getByRole("menuitem", { name: /^title/ }));

    expect(changeLocale).not.toHaveBeenCalled();
    expect(await screen.findByRole("menuitemradio", { name: "English" })).toBeChecked();
    expect(screen.getByRole("menuitemradio", { name: "Français" })).not.toBeChecked();

    await user.click(screen.getByRole("menuitemradio", { name: "Nederlands" }));

    expect(changeLocale).toHaveBeenCalledExactlyOnceWith("nl");
  });

  it.each(["isChanging", "isLoading"] as const)("does not open while %s", (state) => {
    busy[state] = true;

    renderMenu();

    expect(screen.getByRole("menuitem", { name: /^title/ })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  it("is absent when only one language is enabled", () => {
    enabledLocales.value = [{ code: "en", name: "English" }];

    renderMenu();

    expect(screen.getByRole("menuitem", { name: "settings" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^title/ })).not.toBeInTheDocument();
  });
});

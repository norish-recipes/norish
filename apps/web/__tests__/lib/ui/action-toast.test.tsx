import { showActionToast } from "@/lib/ui/action-toast";
import { Toast } from "@heroui/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

describe("the action toast", () => {
  it("runs its action once, however often it is pressed", () => {
    const action = vi.fn();

    render(<Toast.Provider />);
    act(() => {
      showActionToast("Groceries added", { action: { label: "Undo", onPress: action } });
    });

    const button = screen.getByRole("button", { name: "Undo" });

    fireEvent.click(button);
    fireEvent.click(button);
    expect(action).toHaveBeenCalledOnce();
  });
});

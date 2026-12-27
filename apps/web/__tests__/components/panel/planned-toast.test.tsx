/** The random recipe's toast: its servings chip opens a popover, and the toast stays for it. */
import { showPlannedToast } from "@/components/Panel/consumers/planned-toast";
import { Toast, toast } from "@heroui/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const labels = {
  planned: "Soup planned",
  servings: "Servings",
  decrease: "Fewer",
  increase: "More",
};

afterEach(() => {
  act(() => toast.clear());
  vi.useRealTimers();
});

describe("the planned toast", () => {
  it("saves the servings once as its popover closes, and outlasts its timeout while open", () => {
    vi.useFakeTimers();
    const setServings = vi.fn();

    render(<Toast.Provider />);
    act(() => showPlannedToast({ itemId: "i1", name: "Soup", servings: 4, setServings }, labels));
    fireEvent.click(screen.getByRole("button", { name: "Servings: 4" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));

    expect(setServings).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(20_000));
    expect(screen.getByText("Soup planned")).toBeTruthy();
    expect(screen.getByTestId("servings-value").textContent).toBe("6");

    fireEvent.keyDown(screen.getByTestId("servings-value"), { key: "Escape" });
    expect(setServings).toHaveBeenCalledExactlyOnceWith(6);
  });

  it("stays gone when its popover closes after it was dismissed", () => {
    vi.useFakeTimers();
    const setServings = vi.fn();

    render(<Toast.Provider />);
    act(() =>
      showPlannedToast(
        { itemId: "i1", name: "Stew", servings: 4, setServings },
        { ...labels, planned: "Stew planned" }
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "Servings: 4" }));
    act(() => toast.clear());
    fireEvent.keyDown(screen.queryByTestId("servings-value") ?? document.body, { key: "Escape" });
    act(() => void vi.advanceTimersByTime(1000));

    expect(screen.queryByText("Stew planned")).toBeNull();
    expect(setServings).toHaveBeenCalledExactlyOnceWith(4);
  });
});

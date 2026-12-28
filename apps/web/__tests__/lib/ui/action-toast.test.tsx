import { showActionToast } from "@/lib/ui/action-toast";
import { Toast, toast } from "@heroui/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const undo = { label: "Undo", onPress: () => {} };

describe("the action toast", () => {
  afterEach(() => {
    act(() => toast.clear());
    vi.useRealTimers();
  });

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

  it("tells a screen reader its action with its title", () => {
    render(<Toast.Provider />);
    act(() => void showActionToast("2 groceries cleared", { action: undo }));
    expect(screen.getByRole("alert")).toHaveTextContent("2 groceries clearedUndo");
  });

  it("keeps the time it has left while another toast covers it", () => {
    vi.useFakeTimers();
    render(<Toast.Provider maxVisibleToasts={1} />);
    const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    const first = () => screen.queryByText("First");

    act(() => void showActionToast("First", { action: undo, onlyHere: true }));
    pass(5000);
    act(() => void showActionToast("Second", { action: undo }));
    pass(2000);
    // Leaving the toasts with the pointer resumes them all.
    act(() => toast.getQueue().pauseAll());
    act(() => toast.getQueue().resumeAll());
    pass(7000);
    expect(screen.queryByText("Second")).toBeNull();
    expect(first()).not.toBeNull();
    pass(2000);
    expect(first()).not.toBeNull();
    pass(2000);
    expect(first()).toBeNull();
  });

  it("runs out under another toast where its action is elsewhere too", () => {
    vi.useFakeTimers();
    render(<Toast.Provider maxVisibleToasts={1} />);
    const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    act(() => void showActionToast("Imported", { action: { ...undo, label: "View" } }));
    pass(5000);
    act(() => void showActionToast("Second", { action: undo }));
    pass(9000);
    expect(screen.queryByText("Second")).toBeNull();
    expect(screen.queryByText("Imported")).toBeNull();
  });
});

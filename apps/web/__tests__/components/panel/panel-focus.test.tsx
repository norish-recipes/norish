/** Keyboard focus follows a panel: into it as it opens, and back to what opened it as it closes. */
import { useEffect, useRef, useState } from "react";
import Panel from "@/components/Panel/Panel";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@testing-library/jest-dom";

function Field() {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => ref.current?.focus(), []);

  return <input ref={ref} aria-label="name" />;
}

function Page({ field = false }: { field?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        olive oil
      </button>
      <Panel open={open} title="Olive oil" onOpenChange={setOpen}>
        <Panel.Body>{field ? <Field /> : <button type="button">Used</button>}</Panel.Body>
      </Panel>
    </>
  );
}

async function openPanel() {
  const opener = screen.getByRole("button", { name: "olive oil" });

  act(() => opener.focus());
  fireEvent.click(opener);
  const panel = await screen.findByRole("dialog");

  return { opener, panel };
}

describe("Panel focus", () => {
  it("goes to the panel, and back to what opened it", async () => {
    render(<Page />);
    const { opener, panel } = await openPanel();

    await waitFor(() => expect(panel).toHaveFocus());
    fireEvent.keyDown(panel, { key: "Escape" });
    // jsdom runs no exit animation, so the drawer is told it ended.
    fireEvent.animationEnd(panel);
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("stays on the field a panel focuses itself", async () => {
    render(<Page field />);
    await openPanel();

    expect(screen.getByRole("textbox", { name: "name" })).toHaveFocus();
  });
});

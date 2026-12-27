/** Keyboard focus follows a panel: into it as it opens, and back to what opened it as it closes. */
import { useEffect, useRef, useState } from "react";
import Panel, { PanelComboBoxPopover } from "@/components/Panel/Panel";
import { ModalFrame, ModalTitle } from "@/components/shared/confirm-modal";
import { ServingsPopover } from "@/components/shared/servings-popover";
import { ComboBox, Input, ListBox } from "@heroui/react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

vi.mock("@/hooks/use-is-mobile", () => ({ useIsMobile: () => false }));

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

/** A page whose opener, or the whole card it is on, is gone once the panel closes. */
function Pantry({ leaves }: { leaves: "button" | "card" }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const gone = (what: typeof leaves) => saved && leaves === what;

  return (
    <main>
      <ul>
        {gone("card") ? null : (
          <li>
            milk
            {gone("button") ? null : (
              <button type="button" onClick={() => setOpen(true)}>
                olive oil
              </button>
            )}
          </li>
        )}
      </ul>
      <Panel
        open={open}
        title="Olive oil"
        onOpenChange={(isOpen) => {
          setSaved(true);
          setOpen(isOpen);
        }}
      >
        <Panel.Body>Restock</Panel.Body>
      </Panel>
    </main>
  );
}

describe("Panel focus", () => {
  it.each([
    ["button", "its card", "listitem"],
    ["card", "the page", "main"],
  ] as const)("goes to what is left when the opener's %s is gone: %s", async (leaves, _, role) => {
    render(<Pantry leaves={leaves} />);
    const { panel } = await openPanel();

    await waitFor(() => expect(panel).toHaveFocus());
    fireEvent.keyDown(panel, { key: "Escape" });
    fireEvent.animationEnd(panel);
    await waitFor(() => expect(screen.getByRole(role)).toHaveFocus());
  });

  it("goes to the panel, and back to what opened it", async () => {
    render(<Page />);
    const { opener, panel } = await openPanel();

    await waitFor(() => expect(panel).toHaveFocus());
    fireEvent.keyDown(panel, { key: "Escape" });
    // jsdom runs no exit animation, so the drawer is told it ended.
    fireEvent.animationEnd(panel);
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("keeps the panel when Escape closes a popover in it", async () => {
    const onOpenChange = vi.fn();

    render(
      <Panel open title="Plan" onOpenChange={onOpenChange}>
        <ServingsPopover
          labels={{ servings: "Servings", decrease: "Fewer", increase: "More" }}
          placement="bottom end"
          servings={2}
          onChange={() => {}}
        />
      </Panel>
    );
    fireEvent.click(await screen.findByRole("button", { name: "Servings: 2" }));
    fireEvent.keyDown(await screen.findByRole("button", { name: "More" }), { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("button", { name: "More" })).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("keeps the panel when Escape closes a combo box's list, and closes it on the next", async () => {
    const onOpenChange = vi.fn();

    render(
      <Panel open title="Plan" onOpenChange={onOpenChange}>
        <ComboBox aria-label="Food" menuTrigger="focus">
          <ComboBox.InputGroup>
            <Input />
          </ComboBox.InputGroup>
          <PanelComboBoxPopover>
            <ListBox>
              <ListBox.Item id="milk" textValue="Milk">
                Milk
              </ListBox.Item>
            </ListBox>
          </PanelComboBoxPopover>
        </ComboBox>
      </Panel>
    );
    const field = await screen.findByRole("combobox", { name: "Food" });

    act(() => field.focus());
    await screen.findByRole("option", { name: "Milk" });
    fireEvent.keyDown(field, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("option", { name: "Milk" })).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps the panel when Escape closes a modal over it, and closes it on the next", async () => {
    const onOpenChange = vi.fn();

    function Page() {
      const [asking, setAsking] = useState(false);

      return (
        <>
          <Panel open title="Milk" onOpenChange={onOpenChange}>
            <button type="button" onClick={() => setAsking(true)}>
              Delete
            </button>
          </Panel>
          <ModalFrame isOpen={asking} onOpenChange={setAsking}>
            <ModalTitle>Delete milk?</ModalTitle>
          </ModalFrame>
        </>
      );
    }
    render(<Page />);
    const opener = await screen.findByRole("button", { name: "Delete" });

    fireEvent.click(opener);
    fireEvent.keyDown(await screen.findByText("Delete milk?"), { key: "Escape" });

    await waitFor(() => expect(screen.queryByText("Delete milk?")).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.keyDown(opener, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays on the field a panel focuses itself", async () => {
    render(<Page field />);
    await openPanel();

    expect(screen.getByRole("textbox", { name: "name" })).toHaveFocus();
  });
});

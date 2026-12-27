"use client";

import React, {
  createContext,
  ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ComboBoxPopover } from "@/components/shared/combo-box";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { usePanelOpenStore } from "@/lib/ui/panel-open";
import { CloseButton } from "@heroui/react";
import { UNSAFE_PortalProvider } from "react-aria";
import { twMerge } from "tailwind-merge";
import { Drawer } from "vaul";

interface PanelProps {
  className?: string;
  contentClassName?: string;
  panelClassName?: string;
  backdropVariant?: "opaque" | "transparent";
  title?: string;
  /** Before the title, outside it: a second view's Back button. */
  titleStart?: ReactNode;
  /** Beside the title, outside it: a status chip, say. The dialog's name stays the title. */
  titleAddon?: ReactNode;
  /** Holds the sheet this tall: what `usePanelHeight` read before its content swapped. */
  height?: number;
  children: ReactNode;
  open?: boolean;
  nested?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const PanelContext = createContext<{
  open: boolean;
  close: () => void;
  toggle: () => void;
  /**
   * The open panel's own element, for overlays to portal into.
   *
   * An overlay left to portal into `<body>` lands outside the drawer, where
   * vaul has set `pointer-events: none` to hold the rest of the page inert —
   * so it renders, but no click ever reaches it (#511). Null when no panel is
   * open, which is exactly when overlays should keep the default container.
   */
  portalContainer: HTMLElement | null;
  measureHeight: () => number;
}>({
  open: false,
  close: () => {},
  toggle: () => {},
  portalContainer: null,
  measureHeight: () => 0,
});

function usePanel() {
  return use(PanelContext);
}

/** Reads the open Panel's height, for its `height` prop to keep. */
export function usePanelHeight() {
  return usePanel().measureHeight;
}

/**
 * Portals the overlays inside it into the open Panel.
 *
 * Outside a Panel they keep the default `<body>` container. Verified in a real
 * browser at a phone-sized viewport: with a Panel open, `<body>` computes
 * `pointer-events: none` and every popover portalled there inherits it — a
 * menu, a select and a date picker alike all render and swallow every tap
 * (#511). Portalling into the panel puts them back under vaul's own
 * `pointer-events: auto`. Wrap popovers only: a full-viewport modal portalled
 * into the panel would be sized by the drawer's transform.
 *
 * React Aria Components only hears this provider from its own copy of
 * `react-aria`, so this app's `react-aria` must stay on the exact version RAC
 * pins, or overlays silently go back to `<body>`.
 */
export function PanelPortal({ children }: { children: ReactNode }) {
  const { portalContainer } = usePanel();

  return (
    <UNSAFE_PortalProvider getContainer={portalContainer ? () => portalContainer : undefined}>
      {children}
    </UNSAFE_PortalProvider>
  );
}

/** How tall a phone's results may grow above the input: about five rows. */
const PHONE_RESULTS_MAX_HEIGHT = 240;

/**
 * A ComboBox's results inside a Panel. On a phone they open above the input: they open
 * nearly empty, so React Aria never flips them, and below is where the keyboard is.
 */
export function PanelComboBoxPopover({ children }: { children: ReactNode }) {
  const phone = useIsMobile();

  return (
    <PanelPortal>
      <ComboBoxPopover
        maxHeight={phone ? PHONE_RESULTS_MAX_HEIGHT : undefined}
        placement={phone ? "top" : undefined}
      >
        {children}
      </ComboBoxPopover>
    </PanelPortal>
  );
}

type PanelSectionProps = {
  children: ReactNode;
  className?: string;
};

type PanelBodyProps = {
  children: ReactNode;
  /** The body holds sections: the gap between them is the panel's. */
  sections?: boolean;
  /** The content scrolls itself (a list), so the body does not. */
  fills?: boolean;
  "data-testid"?: string;
};

const PANEL_MAX_HEIGHT_CLASS = "max-h-[80dvh]";

const BACKDROP_VARIANT_CLASSES: Record<NonNullable<PanelProps["backdropVariant"]>, string> = {
  opaque: "bg-(--backdrop)",
  transparent: "bg-transparent",
};

function PanelBody({ children, sections, fills, "data-testid": testId }: PanelBodyProps) {
  return (
    <div
      className={twMerge(
        "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pt-2 pb-4",
        sections && "gap-5",
        fills && "overflow-hidden"
      )}
      data-slot="panel-body"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

function PanelFooter({ children, className }: PanelSectionProps) {
  return (
    <footer
      className={twMerge("flex shrink-0 items-center justify-end gap-2 px-5 pt-2 pb-4", className)}
      data-slot="panel-footer"
    >
      {children}
    </footer>
  );
}

/** Focuses something on the page that holds no focus of its own, so Tab goes on from there. */
function focusPlace(place: HTMLElement) {
  if (!place.hasAttribute("tabindex")) {
    place.tabIndex = -1;
    place.addEventListener("blur", () => place.removeAttribute("tabindex"), { once: true });
  }
  place.focus({ preventScroll: true });
}

type PanelComponent = React.FC<PanelProps> & {
  Body: typeof PanelBody;
  Footer: typeof PanelFooter;
};

/**
 * A bottom sheet. Its children mount only while it is open and through its exit animation (the
 * drawer's content unmounts after it), so a component inside reads and listens only then.
 */
const PanelRoot: React.FC<PanelProps> = ({
  className = "",
  contentClassName = "",
  panelClassName = "",
  backdropVariant = "opaque",
  title = "",
  titleStart,
  titleAddon,
  height,
  nested = false,
  children,
  open: controlledOpen,
  onOpenChange,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  // State, not a ref: overlays need to re-render once the panel element exists.
  const [contentElement, setContentElement] = useState<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const measureHeight = useCallback(() => dialogRef.current?.offsetHeight ?? 0, []);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = useCallback(
    (v: boolean) => {
      if (!isControlled) setInternalOpen(v);
      onOpenChange?.(v);
    },
    [isControlled, onOpenChange]
  );

  // Toasts move to the top while a phone's panel is open.
  const markPanelOpen = usePanelOpenStore((state) => state.markPanelOpen);
  useEffect(() => (open ? markPanelOpen() : undefined), [open, markPanelOpen]);

  // What had the focus as the panel opened, read before its content can take it, and the card or
  // row it is on, which can outlive it.
  const openerRef = useRef<{ opener: Element | null; item: HTMLElement | null }>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const opener = document.activeElement;

    openerRef.current = { opener, item: opener?.closest("li") ?? null };
  }, [open]);

  // A closing panel stays mounted as it animates out, so it gives up the focus: Enter is not its.
  useLayoutEffect(() => {
    const focused = document.activeElement;

    if (!open && focused instanceof HTMLElement && contentElement?.contains(focused)) {
      focused.blur();
    }
  }, [open, contentElement]);

  const close = useCallback(() => setOpen(false), [setOpen]);
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);
  const contentClasses = twMerge(
    "mx-auto w-full max-w-[420px]",
    PANEL_MAX_HEIGHT_CLASS,
    contentClassName
  );
  const dialogClasses = twMerge("min-h-0", PANEL_MAX_HEIGHT_CLASS, panelClassName);

  const Root = nested ? Drawer.NestedRoot : Drawer.Root;

  return (
    // Its drawer portals out, so the wrapper takes no space: an empty box in a flex row adds a gap.
    <div data-panel className={twMerge("contents", className)}>
      {/* The content stays mounted through the exit animation, so gate on `open`: a
          closing panel must not capture overlays. */}
      <PanelContext
        value={{
          open,
          close,
          toggle,
          portalContainer: open ? contentElement : null,
          measureHeight,
        }}
      >
        {/* repositionInputs resizes the sheet and force-scrolls the focused field to
            the top of its scroll container on iOS, which throws a scrolled panel body
            out of view; Radix's RemoveScroll still locks the page behind the sheet. */}
        <Root handleOnly open={open} repositionInputs={false} onOpenChange={setOpen}>
          <Drawer.Portal>
            <Drawer.Overlay
              className={twMerge(
                "fixed inset-0 z-[1000]",
                BACKDROP_VARIANT_CLASSES[backdropVariant]
              )}
              data-variant={backdropVariant}
            />
            <Drawer.Content
              ref={setContentElement}
              aria-describedby={undefined}
              aria-label={title || "Panel"}
              // Overlays portal here rather than into the scrolling body, which
              // would clip them.
              className={twMerge(
                "fixed inset-x-0 bottom-0 z-[1001] flex flex-col outline-none",
                contentClasses
              )}
              // Vaul focuses nothing, which leaves Tab on the page behind. Focus goes back to the
              // opener, or where it was, unless another panel has taken it since.
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (document.activeElement !== document.body) return;
                const { opener, item } = openerRef.current ?? {};

                if (opener?.isConnected) {
                  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });

                  return;
                }
                const place = item?.isConnected ? item : document.querySelector("main");

                if (place) focusPlace(place);
              }}
              // The drawer hears Escape first, but it is for an overlay open over it: React Aria hides
              // all else from assistive tech for each popover, list or modal, the panel's handle too.
              onEscapeKeyDown={(event) => {
                const handle = contentElement?.querySelector("[data-slot=panel-handle]");

                if (handle?.closest("[aria-hidden=true], [inert]")) event.preventDefault();
              }}
              onOpenAutoFocus={({ currentTarget }) => {
                if (currentTarget instanceof HTMLElement) {
                  currentTarget.focus({ preventScroll: true });
                }
              }}
            >
              <div
                ref={dialogRef}
                style={{ height }}
                className={twMerge(
                  "border-border relative flex min-h-0 flex-col overflow-hidden rounded-t-[calc(var(--radius)*2)] border-x border-t bg-(--overlay) text-(--overlay-foreground) shadow-(--overlay-shadow)",
                  dialogClasses
                )}
                data-slot="panel-dialog"
              >
                <div
                  className="relative z-10 flex shrink-0 items-center justify-center py-3"
                  data-slot="panel-handle"
                >
                  <Drawer.Handle className="cursor-grab !bg-(--default) active:cursor-grabbing" />
                </div>
                <CloseButton
                  aria-label="Close panel"
                  className="absolute top-3 right-3 z-30"
                  onPress={close}
                />

                <header className="flex shrink-0 flex-col gap-1 px-5 pb-2" data-slot="panel-header">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 pr-8">
                    {titleStart}
                    <Drawer.Title
                      className={title ? "text-lg font-semibold" : "sr-only"}
                      data-slot="panel-heading"
                    >
                      {title || "Panel"}
                    </Drawer.Title>
                    {titleAddon}
                  </div>
                </header>

                {children}
              </div>
            </Drawer.Content>
          </Drawer.Portal>
        </Root>
      </PanelContext>
    </div>
  );
};

export const Panel = Object.assign(PanelRoot, {
  Body: PanelBody,
  Footer: PanelFooter,
}) satisfies PanelComponent;

export default Panel;

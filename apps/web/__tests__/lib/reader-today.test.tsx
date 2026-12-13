import { ReaderTodayProvider } from "@/components/reader-today";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { useToday } from "@norish/shared-react/reader";
import { dateKey } from "@norish/shared/lib/helpers";

function Today() {
  return <>{useToday()}</>;
}

describe("useToday", () => {
  it("renders the server's date on the server", () => {
    expect(
      renderToString(
        <ReaderTodayProvider value="2020-02-02">
          <Today />
        </ReaderTodayProvider>
      )
    ).toBe("2020-02-02");
  });

  it("hydrates with the server's date, then follows the browser's", async () => {
    const page = (
      <ReaderTodayProvider value="2020-02-02">
        <Today />
      </ReaderTodayProvider>
    );
    const container = document.createElement("div");

    container.innerHTML = renderToString(page);
    document.body.append(container);
    const onRecoverableError = vi.fn();

    await act(async () => {
      hydrateRoot(container, page, { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toBe(dateKey(new Date()));
    container.remove();
  });
});

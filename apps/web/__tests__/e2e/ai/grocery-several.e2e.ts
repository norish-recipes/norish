/** Several groceries at once: typed or pasted foods fill the "to add" list, checked before Add. */
import { openGroceries, rowFor } from "../harness/groceries";
import { callTrpc } from "../harness/trpc";
import { expect, test } from "./fixture";

type Line = { name: string | null; amount: number | null; unit: string | null };

test("typed and pasted foods fill the to add list, and Add puts them on, offline too", async ({
  browser,
  aiStack,
}) => {
  // Letters only, so no amount is read out of a name.
  const tag = [...String(Date.now())].map((digit) => "abcdefghij"[Number(digit)]).join("");
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const lines = async () => {
    const { groceries } = await callTrpc<{ groceries: Line[] }>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "groceries.list"
    );

    return groceries
      .filter((line) => line.name?.includes(tag))
      .map(({ name, amount, unit }) => `${amount ?? "-"} ${unit ?? "-"} ${name}`)
      .sort((a, b) => a.localeCompare(b));
  };

  try {
    const page = await context.newPage();

    await openGroceries(page);
    await page.getByRole("button", { name: "Add Item" }).click();
    const panel = page.getByRole("dialog", { name: "Add Grocery" });
    const field = panel.getByPlaceholder("e.g., 2 lbs chicken breast");
    const toAdd = (name: string) => panel.locator(`[data-grocery-to-add="${name}"]`);
    const add = panel.getByRole("button", { name: "Add", exact: true });

    // One food adds straight away.
    await field.fill(`tea ${tag}`);
    await field.press("Enter");
    await expect(rowFor(page, `tea ${tag}`)).toBeVisible();

    // Several go to the list, to be checked.
    await field.fill(`jam ${tag}, bin bags ${tag}`);
    await field.press("Enter");
    await expect(field).toHaveValue("");
    await expect(toAdd(`jam ${tag}`)).toBeVisible();
    await expect(toAdd(`bin bags ${tag}`)).toBeVisible();
    // Only the single one is on the list.
    await expect.poll(lines).toEqual([`- - tea ${tag}`]);

    // Offline, a pasted list keeps its lines and Add still works.
    await context.setOffline(true);
    await page.evaluate(
      (text) => navigator.clipboard.writeText(text),
      `- [ ] 1,5 l milk ${tag}\n\n• 2 uien ${tag}\n☐ onions ${tag}, diced`
    );
    await field.focus();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(field).toHaveValue("");
    await expect(toAdd(`milk ${tag}`)).toContainText("1.5");
    await expect(toAdd(`uien ${tag}`)).toContainText("2");
    await expect(toAdd(`onions ${tag}, diced`)).toBeVisible();

    await add.click();
    await expect(toAdd(`milk ${tag}`)).toBeHidden();
    await expect(rowFor(page, `milk ${tag}`)).toBeVisible();
    await context.setOffline(false);

    await expect
      .poll(lines)
      .toEqual(
        [
          `- - bin bags ${tag}`,
          `- - jam ${tag}`,
          `- - onions ${tag}, diced`,
          `- - tea ${tag}`,
          `1.5 liter milk ${tag}`,
          `2 - uien ${tag}`,
        ].sort((a, b) => a.localeCompare(b))
      );
  } finally {
    await context.close();
  }
});

test("the list holds what a typed grocery holds, and drops numbering and a last comma", async ({
  browser,
  aiStack,
}) => {
  const tag = [...String(Date.now())].map((digit) => "abcdefghij"[Number(digit)]).join("");
  const number = String(Date.now());
  const long = (letter: string) => `${letter.repeat(101)} ${tag}`;
  const context = await browser.newContext({
    baseURL: aiStack.baseURL,
    storageState: { cookies: aiStack.ownerCookies, origins: [] },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const names = async () => {
    const { groceries } = await callTrpc<{ groceries: Line[] }>(
      aiStack.baseURL,
      aiStack.ownerCookies,
      "groceries.list"
    );

    return groceries
      .flatMap(({ name }) => (name && (name.includes(tag) || name === number) ? [name] : []))
      .sort((a, b) => a.localeCompare(b));
  };

  try {
    const page = await context.newPage();

    await openGroceries(page);
    await page.getByRole("button", { name: "Add Item" }).click();
    const panel = page.getByRole("dialog", { name: "Add Grocery" });
    const field = panel.getByPlaceholder("e.g., 2 lbs chicken breast");
    const toAdd = (name: string) => panel.locator(`[data-grocery-to-add="${name}"]`);
    const add = panel.getByRole("button", { name: "Add", exact: true });
    const paste = async (text: string) => {
      await page.evaluate((copied) => navigator.clipboard.writeText(copied), text);
      await field.focus();
      await page.keyboard.press("ControlOrMeta+V");
    };

    await field.fill(`milk ${tag}, `);
    await field.press("Enter");
    await field.fill(long("a"));
    await field.press("Enter");
    await expect.poll(names).toEqual([long("a"), `milk ${tag}`]);

    await field.fill(`${long("b")}, ${long("c")}`);
    await field.press("Enter");
    await expect(field).toHaveValue("");
    await add.click();
    await expect(toAdd(long("b"))).toBeHidden();

    await paste(`${number}\n1. rice ${tag}\n2) oil ${tag}`);
    await expect(toAdd(number)).toBeVisible();
    await expect(toAdd(`rice ${tag}`)).toBeVisible();
    await add.click();
    await expect
      .poll(names)
      .toEqual(
        [number, long("a"), long("b"), long("c"), `milk ${tag}`, `oil ${tag}`, `rice ${tag}`].sort(
          (a, b) => a.localeCompare(b)
        )
      );

    // An amount no grocery holds is refused as when typed alone, and takes no other row with it.
    await paste(`100000000 kg flour ${tag}\nsalt ${tag}`);
    await add.click();
    await expect.poll(names).toContain(`salt ${tag}`);
    await expect(toAdd(`flour ${tag}`)).toBeVisible();
    expect(await names()).not.toContain(`flour ${tag}`);
  } finally {
    await context.close();
  }
});

// @vitest-environment node

/**
 * Text becomes an ingredient line only through @norish/shared/lib/ingredient-line. Lint never
 * visits a test file, so this lints a fixture with the web app's real config, where a later core
 * no-restricted-imports (restrictEnvAccess) would replace an unnamespaced one.
 */
import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const webRoot = path.resolve(import.meta.dirname, "../..");

/** The rule's messages for `code` linted as a file of the app the typed config knows. */
async function messagesFor(code: string) {
  const eslint = new ESLint({ cwd: webRoot });
  const [result] = await eslint.lintText(code, {
    filePath: path.join(webRoot, "lib/clipboard-url.ts"),
  });

  expect(result!.messages.filter(({ fatal }) => fatal)).toEqual([]);

  return result!.messages
    .filter(({ ruleId }) => ruleId?.startsWith("ingredients/"))
    .map(({ ruleId, line }) => `${line} ${ruleId}`);
}

describe("parse-ingredient outside the ingredient-line module", () => {
  it("is an error in every form an import takes", async () => {
    const code = [
      'import { parseIngredient } from "parse-ingredient";',
      'import type { Ingredient } from "parse-ingredient";',
      'export { unitsOfMeasure } from "parse-ingredient";',
      'const required = require("parse-ingredient");',
      'const loaded = import("parse-ingredient");',
      "export { parseIngredient, required, loaded };",
      "export type { Ingredient };",
      "",
    ].join("\n");

    expect(await messagesFor(code)).toEqual([
      "1 ingredients/no-restricted-imports",
      "2 ingredients/no-restricted-imports",
      "3 ingredients/no-restricted-imports",
      "4 ingredients/no-restricted-syntax",
      "5 ingredients/no-restricted-syntax",
    ]);
  }, 60_000);

  it("leaves the module's own entry points alone", async () => {
    const code =
      'import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";\n\nexport { parseIngredientLine };\n';

    expect(await messagesFor(code)).toEqual([]);
  }, 60_000);
});

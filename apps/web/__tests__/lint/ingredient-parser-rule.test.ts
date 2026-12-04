// @vitest-environment node
// Lint never visits test files, so fixtures go through the web app's real config, where a later
// core no-restricted-imports would replace an unnamespaced rule; untyped, so any path lints.
import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const webRoot = path.resolve(import.meta.dirname, "../..");
// Assembled, so the workspace import check doesn't read the fixtures as this file's imports.
const parser = `${"parse-ingredient"}`;

/** The ingredient rules' line and severity for `code` linted as a made-up file of the app. */
async function messagesFor(code: string) {
  const eslint = new ESLint({
    cwd: webRoot,
    overrideConfig: { languageOptions: { parserOptions: { projectService: false } } },
  });
  const [result] = await eslint.lintText(code, {
    filePath: path.join(webRoot, "lib/ingredient-parser-fixture.ts"),
  });

  expect(result!.messages.filter(({ fatal }) => fatal)).toEqual([]);

  return result!.messages
    .filter(({ ruleId }) => ruleId?.startsWith("ingredients/"))
    .map(({ ruleId, line, severity }) => `${line} ${ruleId} ${severity}`);
}

describe("parse-ingredient outside the ingredient-line module", () => {
  it("is an error in every form an import takes, deep paths included", async () => {
    const code = [
      `import { parseIngredient } from "${parser}";`,
      `import type { Ingredient } from "${parser}";`,
      `export { unitsOfMeasure } from "${parser}";`,
      `const required = require("${parser}");`,
      `const loaded = import("${parser}");`,
      `import deep from "${parser}/dist/index.js";`,
      "export { parseIngredient, required, loaded, deep };",
      "export type { Ingredient };",
      "",
    ].join("\n");

    expect(await messagesFor(code)).toEqual([
      "1 ingredients/no-restricted-imports 2",
      "2 ingredients/no-restricted-imports 2",
      "3 ingredients/no-restricted-imports 2",
      "4 ingredients/no-restricted-syntax 2",
      "5 ingredients/no-restricted-syntax 2",
      "6 ingredients/no-restricted-imports 2",
    ]);
  });

  it("leaves the module's own entry points alone", async () => {
    const code =
      'import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";\n\nexport { parseIngredientLine };\n';

    expect(await messagesFor(code)).toEqual([]);
  });
});

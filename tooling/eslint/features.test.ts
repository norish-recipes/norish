import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, expect, it } from "vitest";

import {
  restrictDomains,
  restrictFeatures,
  restrictIngredientParser,
  restrictOnDeviceModel,
  restrictTRPC,
} from "./features.ts";

const root = mkdtempSync(path.join(tmpdir(), "features-rule-"));

afterAll(() => rmSync(root, { recursive: true, force: true }));

function folders(...dirs: string[]) {
  for (const dir of dirs) mkdirSync(path.join(root, dir), { recursive: true });
}

/** The rule messages one import in `file` gets under `config`, both relative to `cwd`. */
function lint(cwd: string, config: Linter.Config[], file: string, from: string): string[] {
  // Every file matches some config, so one the rule leaves alone is linted, not skipped.
  const everyFile = { files: ["**/*.{ts,tsx}"] };

  return new Linter({ cwd })
    .verify(
      `import x from "${from}";\nexport default x;\n`,
      [everyFile, ...config],
      path.join(cwd, file)
    )
    .map(({ message }) =>
      message.replace(/^.* import is restricted from being used by a pattern\. /, "")
    );
}

describe("restrictDomains", () => {
  folders(
    "shared-react/src/groceries",
    "shared-react/src/recipes",
    "shared-react/src/trpc",
    "shared-react/src/offline/react"
  );
  const cwd = path.join(root, "shared-react");
  const config = restrictDomains(cwd, {
    srcDir: "src",
    crossCutting: ["trpc", "offline"],
  });
  const at = (file: string, from: string) => lint(cwd, config, `src/${file}`, from);

  it("stops a domain importing another, by path or package name", () => {
    expect(at("groceries/list.ts", "../recipes/detail")).toEqual([
      "A domain imports only itself and cross-cutting folders.",
    ]);
    expect(at("groceries/list.ts", "@norish/shared-react/recipes")).toHaveLength(1);
  });

  it("lets a domain import itself and cross-cutting folders", () => {
    expect(at("groceries/list.ts", "./row")).toEqual([]);
    expect(at("groceries/list.ts", "../trpc")).toEqual([]);
    expect(at("groceries/list.ts", "@norish/shared-react/offline")).toEqual([]);
  });

  it("stops a cross-cutting folder importing a domain", () => {
    expect(at("trpc/client.ts", "../groceries")).toEqual([
      "A cross-cutting folder imports only other cross-cutting folders.",
    ]);
    expect(at("offline/react/hook.ts", "../../recipes/detail")).toHaveLength(1);
    expect(at("offline/react/hook.ts", "@norish/shared-react/groceries")).toHaveLength(1);
  });

  it("lets a cross-cutting folder import another", () => {
    expect(at("offline/engine.ts", "../trpc")).toEqual([]);
  });
});

describe("restrictFeatures", () => {
  folders("web/features/groceries", "web/features/recipes", "web/app/groceries", "web/components");
  const cwd = path.join(root, "web");
  const config = restrictFeatures(cwd, {
    featuresDir: "features",
    appDir: "app",
    routeFiles: ["app/**/page.tsx"],
  });
  const at = (file: string, from: string) => lint(cwd, config, file, from);

  const shared = "Only route files import from a feature.";
  const sibling =
    "A feature never imports another; code two features use goes in the shared folders.";

  it("keeps shared code out of every feature", () => {
    expect(at("components/card.tsx", "@/features/groceries")).toEqual([shared]);
    expect(at("components/card.tsx", "@/features/groceries/screens/list")).toEqual([shared]);
    expect(at("components/card.tsx", "../features/recipes/screens/detail")).toHaveLength(1);
  });

  it("lets a route file import from inside a feature", () => {
    expect(at("app/groceries/page.tsx", "@/features/groceries/screens/list")).toEqual([]);
  });

  it("keeps other app files out of every feature", () => {
    expect(at("app/groceries/client.tsx", "@/features/groceries")).toEqual([shared]);
    expect(at("app/groceries/client.tsx", "@/features/groceries/screens/list")).toEqual([shared]);
  });

  it("keeps a feature out of another, by alias or relative path", () => {
    expect(at("features/groceries/list.tsx", "@/features/recipes")).toEqual([sibling]);
    expect(at("features/groceries/list.tsx", "@/features/recipes/panels/detail")).toEqual([
      sibling,
    ]);
    expect(at("features/groceries/list.tsx", "../recipes")).toHaveLength(1);
    expect(at("features/groceries/list.tsx", "../recipes/panels/detail")).toHaveLength(1);
  });

  it("lets a feature import inside itself", () => {
    expect(at("features/groceries/list.tsx", "./row")).toEqual([]);
    expect(at("features/groceries/list.tsx", "@/features/groceries")).toEqual([]);
    expect(at("features/groceries/list.tsx", "@/features/groceries/row")).toEqual([]);
  });
});

describe("restrictTRPC", () => {
  const cwd = path.join(root, "app");
  const config = restrictTRPC({ "lib/bridge.ts": "The bridge hands the client to a library." });
  const at = (file: string, code: string, languageOptions: Linter.LanguageOptions = {}) =>
    new Linter({ cwd })
      .verify(
        code,
        [{ files: ["**/*.{ts,tsx}"], languageOptions }, ...config],
        path.join(cwd, file)
      )
      .map(({ message }) => message.replace(/^.* is restricted\. /, ""));
  // Assembled, so the workspace import check doesn't read the fixtures as this file's imports.
  const from = (names: string) => `import ${names} from "${"@norish/shared-react"}/trpc";`;
  const banned = "Call tRPC through a named hook in the shared-react domain it reads.";

  it("bans useTRPC and useTRPCClient from the app, by name or namespace", () => {
    expect(at("components/card.tsx", from("{ useTRPC }"))).toEqual([banned]);
    expect(at("features/list.tsx", from("{ useTRPCClient }"))).toEqual([banned]);
    expect(at("features/list.tsx", from("* as trpc"))).toHaveLength(1);
  });

  it("bans re-exporting them", () => {
    const reexport = `export { useTRPC } from "${"@norish/shared-react"}/trpc";`;

    expect(at("components/hooks.ts", reexport)).toEqual([banned]);
  });

  it("bans a type-only import too, on purpose: a hook's type is no reason to name it", () => {
    const typed = from("type { useTRPC }");

    expect(at("components/card.tsx", typed, { parser: tseslint.parser })).toEqual([banned]);
  });

  it("leaves the rest of the tRPC folder importable", () => {
    expect(at("lib/offline.tsx", from("{ useConnectionStatus }"))).toEqual([]);
  });

  it("lets a named exception import them", () => {
    expect(at("lib/bridge.ts", from("{ useTRPC }"))).toEqual([]);
  });
});

describe("restrictIngredientParser", () => {
  const cwd = path.join(root, "parser");
  // Assembled, so the workspace import check doesn't read the fixtures as this file's imports.
  const parser = `${"parse-ingredient"}`;
  const at = (code: string) =>
    new Linter({ cwd })
      .verify(code, restrictIngredientParser, path.join(cwd, "lib/lines.ts"))
      .map(({ ruleId, severity }) => `${ruleId} ${severity}`);

  it("is an error to import it, by name or deep path", () => {
    expect(at(`import x from "${parser}";\nexport default x;\n`)).toEqual([
      "ingredients/no-restricted-imports 2",
    ]);
    expect(at(`import x from "${parser}/dist/index.js";\nexport default x;\n`)).toEqual([
      "ingredients/no-restricted-imports 2",
    ]);
  });

  it("is an error to require or import() it", () => {
    expect(at(`require("${parser}");\nimport("${parser}/dist/index.js");\n`)).toEqual([
      "ingredients/no-restricted-syntax 2",
      "ingredients/no-restricted-syntax 2",
    ]);
  });

  it("leaves other packages and the module alone", () => {
    expect(at(`import x from "${parser}-extra";\nexport default x;\n`)).toEqual([]);
    expect(at(`import x from "@norish/shared/lib/ingredient-line";\nexport default x;\n`)).toEqual(
      []
    );
  });
});

describe("restrictOnDeviceModel", () => {
  const cwd = path.join(root, "model");
  // Assembled, so the workspace import check doesn't read the fixtures as this file's imports.
  const [sdk, apple] = [`${"ai"}`, `${"@react-native-ai"}/apple`];
  const at = (code: string, file = "src/features/x/y.ts") =>
    new Linter({ cwd })
      .verify(
        code,
        // Some config for every file, so the module the rule leaves out is linted too.
        [{ files: ["**/*.ts"] }, ...restrictOnDeviceModel(["src/lib/model.ts"])],
        path.join(cwd, file)
      )
      .map(({ ruleId, severity }) => `${ruleId} ${severity}`);

  it("is an error to import the SDK or Apple's model, by name, deep path, require or import()", () => {
    expect(at(`import { generateText } from "${sdk}";\nexport default generateText;\n`)).toEqual([
      "model/no-restricted-imports 2",
    ]);
    expect(at(`import x from "${sdk}/test";\nexport default x;\n`)).toEqual([
      "model/no-restricted-imports 2",
    ]);
    expect(at(`import x from "${apple}";\nexport default x;\n`)).toEqual([
      "model/no-restricted-imports 2",
    ]);
    expect(at(`require("${apple}");\nimport("${sdk}");\nimport("${sdk}/test");\n`)).toEqual([
      "model/no-restricted-syntax 2",
      "model/no-restricted-syntax 2",
      "model/no-restricted-syntax 2",
    ]);
  });

  it("leaves the one module and other packages alone", () => {
    expect(at(`import x from "${apple}";\nexport default x;\n`, "src/lib/model.ts")).toEqual([]);
    expect(at(`import x from "${sdk}-sdk-ollama";\nimport("aim");\nexport default x;\n`)).toEqual(
      []
    );
  });
});

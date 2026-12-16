import { readdirSync } from "node:fs";
import path from "node:path";
import type { ESLint, Linter } from "eslint";
import { defineConfig } from "eslint/config";
import { builtinRules } from "eslint/use-at-your-own-risk";

// The core rules registered a second time, so restrictEnvAccess's no-restricted-imports and
// react's no-restricted-syntax keep their configs.
const noRestrictedImports = builtinRules.get("no-restricted-imports");
const noRestrictedSyntax = builtinRules.get("no-restricted-syntax");
if (!noRestrictedImports || !noRestrictedSyntax) {
  throw new Error("ESLint no longer ships no-restricted-imports or no-restricted-syntax");
}
const plugin: ESLint.Plugin = {
  rules: {
    "no-restricted-imports": noRestrictedImports,
    "no-restricted-syntax": noRestrictedSyntax,
  },
};

const restrict = (group: string[], message: string): Linter.RulesRecord => ({
  "features/no-restricted-imports": ["error", { patterns: [{ group, message }] }],
});

// A path and everything under it.
const andBelow = (pattern: string) => [pattern, `${pattern}/**`];

// Matches every alias and relative path to a feature or into one: @/features/x, ../features/x/y.
const anyFeature = andBelow("**/features/*");

// Imports run one way: shared code, then features, then routes. Only route files import a feature,
// and a feature imports no other: a panel several features open lives in the shared folders.
export const restrictFeatures = (
  root: string,
  options: { featuresDir: string; appDir: string; routeFiles: string[] }
) => {
  const { featuresDir, appDir, routeFiles } = options;
  const features = readdirSync(path.join(root, featuresDir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  return defineConfig(
    { plugins: { features: plugin } },
    {
      files: ["**/*.{js,ts,tsx}"],
      ignores: [...routeFiles, `${featuresDir}/**`],
      rules: restrict(anyFeature, "Only route files import from a feature."),
    },
    ...features.map((feature) => ({
      files: [`${featuresDir}/${feature}/**/*.{js,ts,tsx}`],
      rules: restrict(
        [
          ...anyFeature,
          ...andBelow(`!**/features/${feature}`),
          // A relative path from one feature into a sibling never names features/.
          ...features
            .filter((other) => other !== feature)
            .flatMap((other) => andBelow(`**/../${other}`)),
        ],
        "A feature never imports another; code two features use goes in the shared folders."
      ),
    }))
  );
};

// A shared-react folder as a relative path or the package's own name reaches it.
const domainPaths = (domain: string) => [
  ...andBelow(`**/../${domain}`),
  ...andBelow(`@norish/shared-react/${domain}`),
];

// shared-react: a domain imports no other domain, and a cross-cutting folder imports no domain.
// Every other folder in srcDir is a domain.
export const restrictDomains = (
  root: string,
  options: { srcDir: string; crossCutting: string[] }
) => {
  const { srcDir, crossCutting } = options;
  const domains = readdirSync(path.join(root, srcDir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => !crossCutting.includes(name));

  return defineConfig(
    { plugins: { features: plugin } },
    {
      files: crossCutting.map((folder) => `${srcDir}/${folder}/**/*.{ts,tsx}`),
      rules: restrict(
        domains.flatMap(domainPaths),
        "A cross-cutting folder imports only other cross-cutting folders."
      ),
    },
    ...domains.map((domain) => ({
      files: [`${srcDir}/${domain}/**/*.{ts,tsx}`],
      rules: restrict(
        domains.filter((other) => other !== domain).flatMap(domainPaths),
        "A domain imports only itself and cross-cutting folders."
      ),
    }))
  );
};

// Both apps: a component reads and writes through named shared-react hooks, never tRPC itself.
// An exception names its file, relative to the app, with one line of why.
export const restrictTRPC = (exceptions: Record<string, string> = {}) =>
  defineConfig(
    { plugins: { trpc: plugin } },
    {
      files: ["**/*.{js,ts,tsx}"],
      ignores: Object.keys(exceptions),
      rules: {
        "trpc/no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "@norish/shared-react/trpc",
                importNames: ["useTRPC", "useTRPCClient"],
                message: "Call tRPC through a named hook in the shared-react domain it reads.",
              },
            ],
          },
        ],
      },
    }
  );

const parserMessage =
  "Text becomes an ingredient line only through @norish/shared/lib/ingredient-line.";

// Every workspace: only packages/shared's ingredient-line.ts imports parse-ingredient, which
// turns that rule off for itself. require() and import() are syntax the import rule doesn't see.
export const restrictIngredientParser = defineConfig({
  files: ["**/*.{js,mjs,cjs,ts,mts,cts,tsx}"],
  plugins: { ingredients: plugin },
  rules: {
    "ingredients/no-restricted-imports": [
      "error",
      {
        paths: [{ name: "parse-ingredient", message: parserMessage }],
        patterns: [{ group: ["parse-ingredient/*"], message: parserMessage }],
      },
    ],
    "ingredients/no-restricted-syntax": [
      "error",
      ...[
        "CallExpression[callee.name='require'][arguments.0.value=/^parse-ingredient\\b/]",
        "ImportExpression[source.value=/^parse-ingredient\\b/]",
      ].map((selector) => ({ selector, message: parserMessage })),
    ],
  },
});

const modelMessage =
  "The On-device Model is reached only through the app's on-device-model module (ADR-0046).";

// The iPhone app: one module holds the AI SDK and Apple's model; `exceptions` names it, relative
// to the app. require() and import() are syntax the import rule doesn't see.
export const restrictOnDeviceModel = (exceptions: string[]) =>
  defineConfig({
    files: ["**/*.{js,mjs,cjs,ts,mts,cts,tsx}"],
    ignores: exceptions,
    plugins: { model: plugin },
    rules: {
      "model/no-restricted-imports": [
        "error",
        {
          paths: [{ name: "ai", message: modelMessage }],
          patterns: [{ group: ["ai/*", "@ai-sdk/*", "@react-native-ai/*"], message: modelMessage }],
        },
      ],
      "model/no-restricted-syntax": [
        "error",
        ...[
          "CallExpression[callee.name='require'][arguments.0.value=/^(ai|@ai-sdk|@react-native-ai)\\b(?!-)/]",
          "ImportExpression[source.value=/^(ai|@ai-sdk|@react-native-ai)\\b(?!-)/]",
        ].map((selector) => ({ selector, message: modelMessage })),
      ],
    },
  });

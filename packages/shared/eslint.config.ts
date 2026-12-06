import { defineConfig } from "eslint/config";

import { baseConfig } from "@norish/eslint-config/base";

export default defineConfig(
  {
    ignores: ["dist/**"],
  },
  baseConfig,
  {
    // The one module that parses ingredient text.
    files: ["src/lib/ingredient-line.ts"],
    rules: { "ingredients/no-restricted-imports": "off" },
  }
);

import { defineConfig } from "eslint/config";

import { baseConfig } from "@norish/eslint-config/base";
import { restrictDomains } from "@norish/eslint-config/features";
import { compiledReactConfig, reactConfig } from "@norish/eslint-config/react";

export default defineConfig(
  {
    ignores: ["dist/**"],
  },
  baseConfig,
  reactConfig,
  compiledReactConfig,
  restrictDomains(import.meta.dirname, {
    srcDir: "src",
    crossCutting: [
      "trpc",
      "platform",
      "offline",
      "config",
      "reader",
      "realtime",
      "page-store",
      "lists",
      "slow-load",
    ],
  })
);

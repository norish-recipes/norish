import { test as base, expect } from "@playwright/test";

import { DEMO_ACCOUNT } from "@norish/shared/contracts/demo";

import { hydratingBrowser } from "../harness/hydration";
import { ProductionStack } from "../harness/production-stack";

export const ADMIN = {
  email: "demo-admin@norish.test",
  password: "demo-admin-password-1",
  name: "Demo Admin",
};
export const MEMBER = { ...DEMO_ACCOUNT, name: "Demo Member" };

/** A Demo Instance of its own: `DEMO_MODE` is read at boot, so no other project shares it. */
export const test = base.extend<Record<never, never>, { stack: ProductionStack }>({
  browser: [async ({ browser }, use) => use(hydratingBrowser(browser)), { scope: "worker" }],
  stack: [
    async ({}, use) => {
      const stack = new ProductionStack({
        project: "demo",
        databaseName: "norish_demo_e2e",
        users: [ADMIN, MEMBER],
        environment: { DEMO_MODE: "true" },
      });

      try {
        await stack.start();
        await use(stack);
      } finally {
        await stack.stop();
      }
    },
    { scope: "worker" },
  ],
});

export { expect };

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { withSerwist } from "@serwist/turbopack";
import createNextIntlPlugin from "next-intl/plugin";

import { getNextIntlRequestConfigPath } from "./config/next-intl-request-config-path.js";

const configDirectory = dirname(fileURLToPath(import.meta.url));
const workspacePackagesDirectory = resolve(configDirectory, "../../packages");
const readPackageJson = (path) => JSON.parse(readFileSync(resolve(configDirectory, path), "utf-8"));
const packageJson = readPackageJson("../../package.json");
const webPackageJson = readPackageJson("./package.json");
const workspacePackages = Array.from(
  new Set([
    webPackageJson.name,
    ...(existsSync(workspacePackagesDirectory)
      ? readdirSync(workspacePackagesDirectory, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => resolve(workspacePackagesDirectory, entry.name, "package.json"))
          .filter((packagePath) => existsSync(packagePath))
          .map((packagePath) => JSON.parse(readFileSync(packagePath, "utf-8")).name)
          .filter((packageName) => packageName.startsWith("@norish/"))
      : []),
  ])
);

const withNextIntl = createNextIntlPlugin(getNextIntlRequestConfigPath());

export default withSerwist(
  withNextIntl({
    // Infer mode, through the Babel plugin (not the experimental Rust one).
    reactCompiler: true,
    // Set at build time; the server reads the same NEXT_PUBLIC_BASE_PATH at runtime.
    basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
    transpilePackages: workspacePackages,
    turbopack: {
      root: resolve(configDirectory, "../.."),
    },
    productionBrowserSourceMaps: false,
    // Norish never uses the image optimizer, and /_next/image is unauthenticated
    // (the auth proxy skips _next); unoptimized makes Next answer it with 404.
    images: { unoptimized: true },
    // Dev-only origins allowed to request dev resources. Loopback is the
    // committed default; add LAN hosts through ALLOWED_DEV_ORIGINS
    // (comma-separated) rather than committing machine-specific addresses.
    allowedDevOrigins: [
      "localhost",
      ...(process.env.ALLOWED_DEV_ORIGINS ?? "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ],
    devIndicators: false,
    env: {
      NEXT_PUBLIC_APP_VERSION: packageJson.version,
    },
    serverExternalPackages: ["pino", "pino-pretty", "thread-stream", "playwright-core"],
    // Before rendering: the settings layout mounts no panel for an address that is not a tab.
    async redirects() {
      return [
        // The Ingredients tab became a list of the Content tab; the query rides along.
        {
          source: "/settings/ingredients",
          destination: "/settings/content/ingredients",
          permanent: false,
        },
      ];
    },
    async headers() {
      return [
        {
          source: "/(.*)",
          headers: [
            {
              key: "X-Content-Type-Options",
              value: "nosniff",
            },
            {
              key: "X-Frame-Options",
              value: "DENY",
            },
            {
              key: "Referrer-Policy",
              value: "strict-origin-when-cross-origin",
            },
          ],
        },
        {
          // @serwist/turbopack serves the worker from a Route Handler rather
          // than public/, so the path is /serwist/sw.js and the handler owns
          // Content-Type + Service-Worker-Allowed. Only the policy headers
          // stay here; re-declaring Content-Type would fight the handler.
          source: "/serwist/:path*",
          headers: [
            {
              key: "Cache-Control",
              value: "no-cache, no-store, must-revalidate",
            },
            {
              key: "Content-Security-Policy",
              value: "default-src 'self'; script-src 'self'",
            },
          ],
        },
      ];
    },
  })
);

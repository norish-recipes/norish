#!/usr/bin/env node
// The image's NORISH_VERSION_REPORT_JSON: the release version, which next.config.js falls back to.
import { readFileSync } from "node:fs";
import path from "node:path";

const manifest = path.resolve(import.meta.dirname, "../../../package.json");

console.log(JSON.stringify({ root: JSON.parse(readFileSync(manifest, "utf8")).version }));

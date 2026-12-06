import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Every locale has every key en has; a key only a translation has is left alone.
const messages = path.join(import.meta.dirname, "../src/messages");
const namespaces = fs
  .readdirSync(path.join(messages, "en"))
  .filter((file) => file.endsWith(".json"));
const locales = fs
  .readdirSync(messages, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "en")
  .map((entry) => entry.name);

const read = (locale: string, file: string): unknown => {
  const target = path.join(messages, locale, file);

  return fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, "utf8")) : {};
};

const keys = (value: unknown, prefix = ""): string[] =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? Object.entries(value).flatMap(([key, child]) =>
        keys(child, prefix ? `${prefix}.${key}` : key)
      )
    : [prefix];

describe.each(locales)("%s", (locale) => {
  it.each(namespaces)("has every key of en/%s", (file) => {
    const present = new Set(keys(read(locale, file)));

    expect(keys(read("en", file)).filter((key) => !present.has(key))).toEqual([]);
  });
});

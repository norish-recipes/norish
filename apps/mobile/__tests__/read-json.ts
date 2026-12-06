import { readFileSync } from "node:fs";

/** The parsed JSON file at `file`, as loose as `JSON.parse`. */
export const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));

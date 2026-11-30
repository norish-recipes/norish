// @vitest-environment node
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const script = join(import.meta.dirname, "..", "reset.sh");

let work: string;
let snapshots: string;

// A fake `docker` that logs every call and fails the one whose arguments contain FAKE_FAIL.
function setup() {
  work = mkdtempSync(join(tmpdir(), "reset-test-"));
  snapshots = join(work, "snap");
  mkdirSync(join(work, "bin"));
  writeFileSync(
    join(work, "bin", "docker"),
    `#!/bin/sh
echo "$*" >>"$FAKE_LOG"
[ -t 0 ] || cat >/dev/null
[ -n "$FAKE_FAIL" ] && case "$*" in *"$FAKE_FAIL"*) exit 1 ;; esac
echo data
`
  );
  chmodSync(join(work, "bin", "docker"), 0o755);
}

function run(command: string, fail = "") {
  const log = join(work, "calls.log");

  writeFileSync(log, "");
  const result = spawnSync("bash", [script, command], {
    encoding: "utf8",
    env: {
      PATH: `${join(work, "bin")}:${process.env.PATH}`,
      DEMO_SNAPSHOT_DIR: snapshots,
      FAKE_LOG: log,
      FAKE_FAIL: fail,
    },
  });

  return { ...result, calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean) };
}

const restoreSteps = [
  "stop norish",
  "psql",
  "find /app/uploads",
  "valkey-cli FLUSHALL",
  "start norish",
];

describe("reset.sh", () => {
  beforeEach(setup);

  it("snapshots the database and the uploads volume", () => {
    const { status, calls } = run("snapshot");

    expect(status).toBe(0);
    expect(calls[0]).toContain("pg_dump");
    expect(calls[1]).toContain("tar -C /app/uploads -cf");
    expect(readFileSync(join(snapshots, "db.sql"), "utf8")).toBe("data\n");
    expect(readFileSync(join(snapshots, "uploads.tar"), "utf8")).toBe("data\n");
  });

  it("restores in order: stop, database, uploads, Valkey, start", () => {
    expect(run("snapshot").status).toBe(0);
    const { status, calls } = run("restore");

    expect(status).toBe(0);
    expect(calls).toHaveLength(restoreSteps.length);
    restoreSteps.forEach((step, i) => expect(calls[i]).toContain(step));
  });

  it.each(restoreSteps.slice(0, -1))(
    "stops with an error and never starts when %s fails",
    (failing) => {
      expect(run("snapshot").status).toBe(0);
      const { status, stderr, calls } = run("restore", failing);

      expect(status).not.toBe(0);
      expect(stderr).toContain("failed at step");
      expect(calls.some((call) => call.includes("start norish"))).toBe(false);
    }
  );

  it("does not touch the app when there is no snapshot", () => {
    const { status, calls } = run("restore");

    expect(status).not.toBe(0);
    expect(calls).toEqual([]);
  });

  it("refuses to run while another run holds the lock", () => {
    mkdirSync(join(snapshots, ".lock"), { recursive: true });
    const { status, stderr, calls } = run("snapshot");

    expect(status).not.toBe(0);
    expect(stderr).toContain("holds");
    expect(calls).toEqual([]);
  });
});

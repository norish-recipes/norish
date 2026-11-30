// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const script = join(import.meta.dirname, "..", "reset.sh");

let work: string;
let snapshots: string;
let uploads: string;

function fakeBin(name: string, body: string) {
  writeFileSync(join(work, "bin", name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(work, "bin", name), 0o755);
}

// A fake `docker` that logs every call and fails the one whose arguments contain FAKE_FAIL.
// The one-off uploads container really runs its command, against a local directory.
function setup() {
  work = mkdtempSync(join(tmpdir(), "reset-test-"));
  snapshots = join(work, "snap");
  uploads = join(work, "uploads");
  mkdirSync(join(work, "bin"));
  mkdirSync(uploads);
  writeFileSync(join(uploads, "kept.txt"), "kept");
  fakeBin(
    "docker",
    `echo "$*" >>"$FAKE_LOG"
[ -n "$FAKE_FAIL" ] && case "$*" in *"$FAKE_FAIL"*) exit 1 ;; esac
case "$*" in *"--entrypoint sh"*)
  eval "last=\\\${$#}"
  exec sh -c "$(printf %s "$last" | sed "s#/app/uploads#$FAKE_UPLOADS#g")" ;;
esac
[ -t 0 ] || cat >/dev/null
case "$*" in *FLUSHALL*) echo "\${FAKE_FLUSH_REPLY:-OK}"; exit 0 ;; esac
echo data`
  );
  fakeBin("find", `[ -n "$FAKE_FIND_NOOP" ] && exit 0\nexec /usr/bin/find "$@"`);
}

function run(command: string, fail = "", extra: Record<string, string> = {}) {
  const log = join(work, "calls.log");

  writeFileSync(log, "");
  const result = spawnSync("bash", [script, command], {
    encoding: "utf8",
    env: {
      PATH: `${join(work, "bin")}:${process.env.PATH}`,
      DEMO_SNAPSHOT_DIR: snapshots,
      FAKE_LOG: log,
      FAKE_FAIL: fail,
      FAKE_UPLOADS: uploads,
      // An exported sleep function that advances bash's clock a minute per call.
      "BASH_FUNC_sleep%%": "() { SECONDS=$((SECONDS + 60)); }",
      ...extra,
    },
  });

  return { ...result, calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean) };
}

function started(calls: string[]) {
  return calls.some((call) => call.includes("start norish"));
}

const restoreSteps = [
  "stop norish",
  "psql",
  "find /app/uploads",
  "valkey-cli FLUSHALL",
  "start norish",
  "exec -T norish node",
];

describe("reset.sh", () => {
  beforeEach(setup);

  it("snapshots the database and the uploads volume", () => {
    const { status, calls } = run("snapshot");

    expect(status).toBe(0);
    expect(calls[0]).toContain("pg_dump");
    expect(calls[1]).toContain("tar -C /app/uploads -cf");
    expect(readFileSync(join(snapshots, "db.sql"), "utf8")).toBe("data\n");
    expect(readFileSync(join(snapshots, "uploads.tar")).length).toBeGreaterThan(0);
  });

  it("restores in order: stop, database, uploads, Valkey, start", () => {
    expect(run("snapshot").status).toBe(0);
    const { status, calls } = run("restore");

    expect(status).toBe(0);
    expect(calls).toHaveLength(restoreSteps.length);
    restoreSteps.forEach((step, i) => expect(calls[i]).toContain(step));
  });

  it.each(restoreSteps.slice(0, 4))(
    "stops with an error and never starts when %s fails",
    (failing) => {
      expect(run("snapshot").status).toBe(0);
      const { status, stderr, calls } = run("restore", failing);

      expect(status).not.toBe(0);
      expect(stderr).toContain("failed at step");
      expect(started(calls)).toBe(false);
    }
  );

  it("does not touch the app when there is no snapshot", () => {
    const { status, calls } = run("restore");

    expect(status).not.toBe(0);
    expect(calls).toEqual([]);
  });

  it("replaces the uploads volume with the snapshot", () => {
    expect(run("snapshot").status).toBe(0);
    writeFileSync(join(uploads, "stale.txt"), "stale");
    expect(run("restore").status).toBe(0);

    expect(existsSync(join(uploads, "kept.txt"))).toBe(true);
    expect(existsSync(join(uploads, "stale.txt"))).toBe(false);
  });

  it("fails and never starts when Valkey answers FLUSHALL with an error", () => {
    expect(run("snapshot").status).toBe(0);
    const { status, stderr, calls } = run("restore", "", {
      FAKE_FLUSH_REPLY: "(error) ERR denied",
    });

    expect(status).not.toBe(0);
    expect(stderr).toContain("flush Valkey");
    expect(started(calls)).toBe(false);
  });

  it("fails and never starts when the uploads volume is not empty after the delete", () => {
    expect(run("snapshot").status).toBe(0);
    const { status, stderr, calls } = run("restore", "", { FAKE_FIND_NOOP: "1" });

    expect(status).not.toBe(0);
    expect(stderr).toContain("replace the uploads volume");
    expect(started(calls)).toBe(false);
  });

  it("fails naming the step when the app never comes up", () => {
    expect(run("snapshot").status).toBe(0);
    const { status, stderr, calls } = run("restore", "exec -T norish node");

    expect(status).not.toBe(0);
    expect(stderr).toContain("failed at step: start the app");
    expect(started(calls)).toBe(true);
  });

  it("stops the app again when it never comes up", () => {
    expect(run("snapshot").status).toBe(0);
    const { calls } = run("restore", "exec -T norish node");

    expect(calls.at(-1)).toContain("stop norish");
    expect(started(calls)).toBe(true);
  });

  it("gives up on the app by a deadline, not a number of attempts", () => {
    expect(run("snapshot").status).toBe(0);
    const { status, calls } = run("restore", "exec -T norish node");
    const probes = calls.filter((c) => c.includes("exec -T norish node"));

    expect(status).not.toBe(0);
    expect(probes.length).toBeGreaterThanOrEqual(5);
    expect(probes.length).toBeLessThanOrEqual(7);
  });

  it("refuses to run while a live process holds the lock", () => {
    mkdirSync(join(snapshots, ".lock"), { recursive: true });
    writeFileSync(join(snapshots, ".lock", "pid"), String(process.pid));
    const { status, stderr, calls } = run("snapshot");

    expect(status).not.toBe(0);
    expect(stderr).toContain("holds");
    expect(calls).toEqual([]);
  });

  it("takes over a lock whose owner is dead and releases it afterwards", () => {
    mkdirSync(join(snapshots, ".lock"), { recursive: true });
    writeFileSync(join(snapshots, ".lock", "pid"), String(spawnSync("true").pid));
    const { status } = run("snapshot");

    expect(status).toBe(0);
    expect(existsSync(join(snapshots, ".lock"))).toBe(false);
  });
});

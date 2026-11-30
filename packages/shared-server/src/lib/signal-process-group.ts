import type { ChildProcess } from "node:child_process";

/** Signals the child's whole process group, so processes it started go with it. */
export function signalProcessGroup(child: ChildProcess, name: NodeJS.Signals): void {
  if (!child.pid) return;

  if (process.platform !== "win32") {
    try {
      process.kill(-child.pid, name);

      return;
    } catch {
      // No process group: signal the child alone.
    }
  }

  child.kill(name);
}

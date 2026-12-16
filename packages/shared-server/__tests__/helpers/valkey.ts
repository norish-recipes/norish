import { readFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import type { StartedValkeyContainer } from "@testcontainers/valkey";
import type { AddressInfo, Socket } from "node:net";
import { ValkeyContainer } from "@testcontainers/valkey";
import { GenericContainer, Wait } from "testcontainers";

/**
 * The Valkey image docker/compose.base.yaml ships. Every test that runs against
 * a real Valkey starts this one, read from the compose file so the two cannot
 * drift apart.
 */
export const VALKEY_IMAGE = composeValkeyImage();

function composeValkeyImage(): string {
  const compose = readFileSync(
    new URL("../../../../docker/compose.base.yaml", import.meta.url),
    "utf8"
  );
  const image = /^\s*image:\s*(valkey\/valkey:\S+)\s*$/m.exec(compose)?.[1];

  if (!image) throw new Error("docker/compose.base.yaml names no Valkey image");

  return image;
}

/**
 * Docker Desktop's VM is shared by every workspace's suites under turbo, so a
 * start can take longer than testcontainers' 60 s default.
 */
export const CONTAINER_START_TIMEOUT_MS = 180_000;

/** A container start again where Docker didn't bind its ports within testcontainers' fixed 30 s,
 * as a full run's concurrent starts can make it; any other failure is thrown at once. */
export async function startSurely<T>(start: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await start();
    } catch (error) {
      const unbound = error instanceof Error && error.message.includes("ports to be bound");

      if (!unbound || attempt >= attempts) throw error;
    }
  }
}

export function startValkey() {
  return startSurely(() =>
    new ValkeyContainer(VALKEY_IMAGE).withStartupTimeout(CONTAINER_START_TIMEOUT_MS).start()
  );
}

/** The Redis image 0.25 shipped, which an install may keep: code with Lua runs on both. */
export const REDIS_IMAGE = "redis:8.10.1";

/** Starts a Valkey or Redis image with its own command, and resolves to its URL. */
export async function startServer(image: string) {
  const container = await startSurely(() =>
    new GenericContainer(image)
      .withExposedPorts(6379)
      .withWaitStrategy(Wait.forLogMessage("Ready to accept connections"))
      .withStartupTimeout(CONTAINER_START_TIMEOUT_MS)
      .start()
  );

  return {
    url: `valkey://${container.getHost()}:${container.getMappedPort(6379)}`,
    stop: () => container.stop(),
  };
}

/** The container's URL as VALKEY_URL takes it: testcontainers hands out redis://. */
export function valkeyUrl(container: StartedValkeyContainer): string {
  return container.getConnectionUrl().replace(/^redis:/, "valkey:");
}

/**
 * A TCP proxy to Valkey whose open connections can be frozen: they stay open
 * and forward nothing, as a connection does when Valkey restarts behind
 * Docker's port forwarding. Connections made after a freeze work normally.
 * Closing it is an outage (every connection drops, new ones are refused), and
 * listening again brings Valkey back on the same port.
 */
export function freezableProxy(target: { host: string; port: number }) {
  let port = 0;
  const open: [Socket, Socket][] = [];
  const all: Socket[] = [];
  const server = createServer((client) => {
    const upstream = connect(target.port, target.host);

    for (const socket of [client, upstream]) {
      socket.on("error", () => {});
      all.push(socket);
    }
    client.pipe(upstream);
    upstream.pipe(client);
    open.push([client, upstream]);
  });

  return {
    /** Listens on a free local port, then on that same one, and resolves to its Valkey URL. */
    listen: () =>
      new Promise<string>((resolve) => {
        server.listen(port, "127.0.0.1", () => {
          port = (server.address() as AddressInfo).port;
          resolve(`valkey://127.0.0.1:${port}`);
        });
      }),
    freeze() {
      for (const [client, upstream] of open.splice(0)) {
        client.unpipe(upstream);
        upstream.unpipe(client);
        client.pause();
        upstream.pause();
      }
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of all.splice(0)) socket.destroy();
        open.length = 0;
        server.close(() => resolve());
      }),
  };
}

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** Two hosts on one loopback server. Only localhost declares a site icon, 64 pixels wide. */
export async function serveSites() {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const hasIcon = request.headers.host?.startsWith("localhost:");

    requests.push(`${request.headers.host?.split(":")[0]}${request.url}`);
    if (request.url === "/") {
      const link = hasIcon ? '<link rel="icon" href="/soup.svg">' : "";

      response
        .writeHead(200, { "content-type": "text/html" })
        .end(`<html><head>${link}</head></html>`);
    } else if (hasIcon && request.url === "/soup.svg") {
      response
        .writeHead(200, { "content-type": "image/svg+xml" })
        .end(
          '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="24" fill="tomato"/></svg>'
        );
    } else {
      response.writeHead(404).end();
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    /** Every request answered, as `host/path`. */
    requests,
    withIcon: `http://localhost:${port}/soup`,
    withoutIcon: `http://127.0.0.1:${port}/soup`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

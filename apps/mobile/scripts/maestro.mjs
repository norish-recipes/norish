// Signs in a disposable account and runs the Maestro flows on the booted simulator.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { ValkeyContainer } from "@testcontainers/valkey";

import { PAGE_NAME, seeder, serveRecipePage } from "./maestro-seed.mjs";

// The browser E2E's stand-in for an AI provider. After the seeds, which register tsx.
// @boundaries-ignore the one fake provider lives with the browser E2E
const { createFakeAIProvider } = await import("../../web/__tests__/e2e/harness/ai-provider.ts");

// An optional argument runs that one flow, with the same setup, instead of the whole folder; a
// second one runs it that many times in a row, to prove it stable.
const only = process.argv[2] && path.resolve(process.argv[2]);
const repeat = Number(process.argv[3] ?? 1);

if (!Number.isInteger(repeat) || repeat < 1) throw new Error(`Not a run count: ${process.argv[3]}`);

if (only && !existsSync(only)) throw new Error(`No flow at ${only}`);

const { PATH = "" } = process.env;

if (!PATH.split(path.delimiter).some((folder) => existsSync(path.join(folder, "maestro")))) {
  console.error(`maestro was not found on the PATH: ${PATH}`);
  process.exit(1);
}

const env = {
  NORISH_EMAIL: "maestro@norish.test",
  NORISH_PASSWORD: "maestro-password-1",
  NORISH_PROXY_PORT: "3998",
  NORISH_PROXY_CONTROL_PORT: "3997",
  NORISH_OLD_SERVER_PORT: "3999",
  ...process.env,
};
// The simulator shares the host's loopback, so nothing here is opened to the network.
const LOOPBACK = "127.0.0.1";

async function freePort() {
  const probe = net.createServer().listen(0, LOOPBACK);

  await once(probe, "listening");
  const { port } = probe.address();

  probe.close();

  return port;
}

const recipePage = await serveRecipePage(LOOPBACK);

// Without NORISH_SERVER_URL the flows get the web build on throwaway Postgres and Valkey
// containers, which Testcontainers removes even when this run dies.
async function startServer() {
  const webDir = path.join(import.meta.dirname, "../../web");
  const build = path.join(webDir, ".next/required-server-files.json");

  if (!existsSync(build)) throw new Error("No web build: run `pnpm build:web` first");

  const [postgres, valkey] = await Promise.all([
    new PostgreSqlContainer("postgres:17-alpine").start(),
    new ValkeyContainer("valkey/valkey:9").start(),
  ]);
  const port = await freePort();
  // A build made under a base path is served under it, as in the browser E2E.
  const basePath = JSON.parse(readFileSync(build, "utf8")).config.basePath ?? "";
  const url = `http://localhost:${port}${basePath}`;
  const child = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
    cwd: webDir,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      PARSER_API_PORT: String(await freePort()),
      DATABASE_URL: postgres.getConnectionUri(),
      VALKEY_URL: valkey.getConnectionUrl().replace(/^redis:/, "valkey:"),
      AUTH_URL: url,
      TRUSTED_ORIGINS: new URL(url).origin,
      NEXT_PUBLIC_BASE_PATH: basePath,
      MASTER_KEY: randomBytes(32).toString("base64"),
      UPLOADS_DIR: await mkdtemp(path.join(os.tmpdir(), "norish-maestro-")),
      PASSWORD_AUTH_ENABLED: "true",
      AUTH_RATE_LIMIT_ENABLED: "false",
      // A few foods from loopback, so recipes resolve to catalogue foods and show their icons.
      INGREDIENT_CATALOGUE_URL: `http://${LOOPBACK}:${recipePage.address().port}/catalogue`,
      // The import flows' recipe page answers on loopback.
      ALLOW_PRIVATE_ADDRESSES: "true",
      LOG_LEVEL: "error",
      NEXT_PUBLIC_LOG_LEVEL: "error",
      TRPC_LOG_LEVEL: "error",
    },
  });

  process.once("exit", () => child.kill("SIGKILL"));

  const deadline = Date.now() + 90_000;

  while (!(await fetch(`${url}/api/v1/health/ready`).catch(() => null))?.ok) {
    if (child.exitCode !== null || Date.now() > deadline) {
      throw new Error("The server did not start");
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return {
    url,
    stop: async () => {
      child.kill();
      await once(child, "exit");
      await Promise.all([postgres.stop(), valkey.stop()]);
    },
  };
}

const { url: serverUrl, stop: stopServer } = env.NORISH_SERVER_URL
  ? { url: env.NORISH_SERVER_URL, stop: async () => {} }
  : await startServer();
const server = serverUrl.replace(/\/+$/, "");
let cookie = "";

async function call(pathname, body) {
  const response = await fetch(`${server}${pathname}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", origin: new URL(server).origin, cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  return { ok: response.ok, response, data: await response.json().catch(() => null) };
}

const trpc = async (procedure, input) => {
  const { ok, data } = await call(`/api/trpc/${procedure}`, input && { json: input });

  if (!ok) throw new Error(`${procedure} failed: ${JSON.stringify(data)}`);

  return data.result.data.json;
};

// GET with the input in the query string, as tRPC reads a query.
const query = async (procedure, input) => {
  const { ok, data } = await call(
    `/api/trpc/${procedure}${input ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""}`
  );

  if (!ok) throw new Error(`${procedure} failed: ${JSON.stringify(data)}`);

  return data.result.data.json;
};
const seed = seeder({ trpc, query });

// Off unless a flow asks, since it changes what an import and a new food do.
const ai = createFakeAIProvider();
let aiOn = false;

await ai.start();

async function setAI(enabled) {
  if (env.NORISH_SERVER_URL) throw new Error("AI is only set up on the throwaway server");

  await trpc("admin.updateAIConfig", {
    enabled,
    provider: "generic-openai",
    endpoint: ai.url,
    model: "test-model",
    temperature: 0,
    maxTokens: 2048,
  });
  aiOn = enabled;
}

const setOnDeviceModel = (on) =>
  trpc("user.setDevicePreferences", { kind: "phone", preferences: { pantryOnDeviceModel: on } });
// What the app's fake recogniser (maestro/fake-speech.ts) has yet to hear.
let said = [];
// The locales it has, null for its own list.
let speechLocales = null;

const credentials = { email: env.NORISH_EMAIL, password: env.NORISH_PASSWORD };

// Fails once the account exists, or when registration is closed and it was made by hand.
await call("/api/auth/sign-up/email", { ...credentials, name: "Maestro" });

const signIn = await call("/api/auth/sign-in/email", credentials);

if (!signIn.ok) throw new Error(`Cannot sign in as ${env.NORISH_EMAIL}: ${signIn.response.status}`);
cookie = signIn.response.headers
  .getSetCookie()
  .map((c) => c.split(";")[0])
  .join("; ");

// The first Account closes registration; the Sign up flow needs it open, so it is opened here and
// put back when the run ends. Only an admin can open it: the seeded Account is one on a new server.
const registrationWasOpen = (await trpc("config.authProviders")).registrationEnabled;
const setRegistration = (enabled) => call("/api/trpc/admin.updateRegistration", { json: enabled });

if (!registrationWasOpen) {
  const opened = await setRegistration(true);

  if (!opened.ok) {
    throw new Error(
      `Cannot open registration on ${server} for the Sign up flow (${opened.response.status}): ` +
        `${env.NORISH_EMAIL} is not an admin. Open registration by hand, or name an admin with ` +
        "NORISH_EMAIL and NORISH_PASSWORD."
    );
  }
  console.log(`Opened registration on ${server}; it is closed again when the run ends.`);
}

// The offline flow cuts this proxy (`POST /cut`) so the backend goes while the simulator's network stays.
const backend = new URL(server);
const sockets = new Set();
// While silent (`POST /silence`) it takes connections and bytes, passes none on and answers nothing.
let silent = false;
const relay = (from, to) => {
  from.on("data", (chunk) => silent || to.write(chunk));
  from.on("end", () => to.end());
};
const proxy = net.createServer((client) => {
  const upstream = net.connect(Number(backend.port || 80), backend.hostname);

  for (const socket of [client, upstream]) {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {
      client.destroy();
      upstream.destroy();
    });
  }
  relay(client, upstream);
  relay(upstream, client);
});
// `min` and `max`, as a read of names waits for them.
const bounds = (route) => ({
  min: Number(route.searchParams.get("min") ?? 0),
  max: Number(route.searchParams.get("max") ?? Infinity),
});
const listenProxy = () => proxy.listen(Number(env.NORISH_PROXY_PORT), LOOPBACK);
const control = createServer(async (request, response) => {
  // The seeding and reading routes the flows call, each answering in JSON: POST seeds from a JSON
  // body (/reset, /recipe, /grocery, /store, /token, /plan, /pantry-add, /say, /ai, /speech-locales), GET reads (/count, /groceries, ...).
  const route = new URL(request.url ?? "/", "http://control");
  const body = await new Promise((resolve) => {
    const chunks = [];

    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString()));
  });

  try {
    if (route.pathname === "/reset") {
      await seed.reset();
      said = [];
      speechLocales = null;
      ai.control.reset();
      if (aiOn) await setAI(false);
      await setOnDeviceModel(true);
    } else if (route.pathname === "/say") {
      // { text, final }: the phrase so far, or as it ended.
      said.push(JSON.parse(body));
    } else if (route.pathname === "/said") {
      response.write(JSON.stringify(said.splice(0)));
    } else if (route.pathname === "/speech-locales") {
      if (request.method === "POST") speechLocales = JSON.parse(body);
      response.write(JSON.stringify(speechLocales));
    } else if (route.pathname === "/on-device-model") {
      await setOnDeviceModel(JSON.parse(body));
    } else if (route.pathname === "/ai") {
      // `answer` is what it answers from now on, or `fail` the words it fails with; `hold` keeps
      // answers back.
      const { on, answer, fail, hold } = JSON.parse(body);

      if (on !== undefined) await setAI(on);
      if (fail) ai.control.failPermanently(fail);
      if (answer) ai.control.succeedWith(answer);
      if (hold !== undefined) ai.control[hold ? "hold" : "release"]();
    } else if (route.pathname === "/recipe") {
      response.write(JSON.stringify({ id: await seed.createRecipe(JSON.parse(body)) }));
    } else if (route.pathname === "/count") {
      response.write(
        JSON.stringify({ count: await seed.countRecipes(route.searchParams.get("name")) })
      );
    } else if (route.pathname === "/grocery-amounts") {
      response.write(JSON.stringify({ amounts: await seed.groceryAmounts(bounds(route)) }));
    } else if (route.pathname === "/groceries") {
      response.write(JSON.stringify({ names: await seed.groceryNames(bounds(route)) }));
    } else if (route.pathname === "/grocery" && request.method === "POST") {
      response.write(JSON.stringify({ id: await seed.createGrocery(JSON.parse(body)) }));
    } else if (route.pathname === "/grocery") {
      const want = {};

      // `done` and `repeats` are true or false, `store` a Store's name, or nothing for none.
      for (const field of ["done", "repeats"]) {
        if (route.searchParams.has(field)) want[field] = route.searchParams.get(field) === "true";
      }
      if (route.searchParams.has("store")) want.store = route.searchParams.get("store") || null;
      response.write(
        JSON.stringify(
          await seed.groceryWhere(route.searchParams.get("name") ?? "", want, {
            within: Number(route.searchParams.get("within") ?? 15_000),
          })
        )
      );
    } else if (route.pathname === "/stores") {
      const is = route.searchParams.get("is");

      response.write(
        JSON.stringify({
          names: await seed.storeNames({ is: is === null ? undefined : JSON.parse(is) }),
        })
      );
    } else if (route.pathname === "/aisle") {
      const is = route.searchParams.get("is");

      response.write(
        JSON.stringify(
          await seed.filedAisle({
            store: route.searchParams.get("store") ?? "",
            food: route.searchParams.get("food") ?? "",
            is: is === "" || is === null ? null : is,
          })
        )
      );
    } else if (route.pathname === "/store") {
      response.write(JSON.stringify({ id: await seed.createStore(JSON.parse(body)) }));
    } else if (route.pathname === "/token") {
      response.write(JSON.stringify({ id: await seed.createToken(JSON.parse(body)) }));
    } else if (["/profile-name", "/tokens", "/api-keys"].includes(route.pathname)) {
      // `is`, as JSON, waits until the account holds it.
      const is = route.searchParams.get("is");
      const read = {
        "/profile-name": "profileName",
        "/tokens": "tokenDomains",
        "/api-keys": "apiKeyNames",
      };

      response.write(
        JSON.stringify({
          is: await seed[read[route.pathname]]({ is: is === null ? undefined : JSON.parse(is) }),
        })
      );
    } else if (route.pathname === "/clipboard") {
      // The simulator's pasteboard, which Maestro cannot read; `is` waits up to 5 s for that text.
      const is = route.searchParams.get("is");
      const paste = () =>
        spawnSync("xcrun", ["simctl", "pbpaste", simulator], { encoding: "utf8" }).stdout;
      const deadline = Date.now() + 5_000;
      let text = paste();

      while (is !== null && text !== is && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        text = paste();
      }
      response.write(JSON.stringify({ text }));
    } else if (route.pathname === "/plan") {
      response.write(JSON.stringify({ id: await seed.createPlanned(JSON.parse(body)) }));
    } else if (route.pathname === "/pantry-add") {
      await seed.addPantry(JSON.parse(body));
    } else if (route.pathname === "/day") {
      const offset = route.searchParams.get("offset") ?? "0";

      if (!/^-?\d+$/.test(offset))
        throw new Error(`offset is not a whole number of days: ${offset}`);
      response.write(JSON.stringify({ key: seed.dayKey(Number(offset)) }));
    } else if (route.pathname === "/planned") {
      const want = (field) => route.searchParams.get(field) ?? undefined;

      response.write(
        JSON.stringify(
          await seed.plannedWhere(route.searchParams.get("name") ?? "", {
            date: want("date"),
            slot: want("slot"),
            servings: want("servings") && Number(want("servings")),
            absent: want("absent") === "true",
          })
        )
      );
    } else if (route.pathname === "/pantry") {
      response.write(JSON.stringify({ names: await seed.pantryNames(bounds(route)) }));
    } else if (route.pathname === "/pantry-entries") {
      response.write(
        JSON.stringify({
          entries: await seed.pantryEntries(
            route.searchParams.get("name") ?? "",
            route.searchParams.get("runOut") === "true"
          ),
        })
      );
    } else if (route.pathname === "/pantry-kept") {
      response.write(
        JSON.stringify(
          await seed.pantryKept(
            route.searchParams.get("search") ?? "",
            route.searchParams.get("custom") ?? "",
            Number(route.searchParams.get("min") ?? 0)
          )
        )
      );
    } else if (route.pathname === "/cut") {
      proxy.close();
      for (const socket of sockets) socket.destroy();
    } else if (route.pathname === "/silence") {
      silent = true;
    } else if (route.pathname === "/restore") {
      // What was kept back is lost, so its connections go too.
      if (silent) for (const socket of sockets) socket.destroy();
      silent = false;
      if (!proxy.listening) listenProxy();
    } else if (route.pathname === "/old" || route.pathname === "/real") {
      tooOld = route.pathname === "/old";
    } else if (route.pathname === "/revoke-other-sessions") {
      // This script's own session stays; the app's, signed in as the same Account, ends.
      await call("/api/auth/revoke-other-sessions", {});
    }
  } catch (error) {
    // A seed that failed fails the flow's next step, not the run.
    console.error(`${route.pathname}: ${error.message}`);
    response.statusCode = 500;
  }
  response.end();
}).listen(Number(env.NORISH_PROXY_CONTROL_PORT), LOOPBACK);

listenProxy();

const flows = path.join(import.meta.dirname, "..", "maestro");
// With several simulators booted, NORISH_SIMULATOR names the one to use (its udid).
const simulator = env.NORISH_SIMULATOR ?? "booted";

const { devices } = JSON.parse(
  spawnSync("xcrun", ["simctl", "list", "devices", "booted", "-j"], { encoding: "utf8" }).stdout
);
const onDuo = Object.values(devices)
  .flat()
  .some(
    ({ udid, deviceTypeIdentifier }) =>
      deviceTypeIdentifier.endsWith("iPhone-Duo") && [udid, "booted"].includes(simulator)
  );

// iOS offers to save and to suggest passwords in sheets that Maestro cannot select, so AutoFill is
// switched off on the simulator, as Settings > AutoFill & Passwords does. Not spawnSync: blocked for
// over the server's 5 s keep-alive, fetch reuses a socket the server closed (ECONNRESET).
await once(
  spawn(
    "xcrun",
    [
      "simctl",
      "spawn",
      simulator,
      "defaults",
      "write",
      "com.apple.WebUI",
      "AutoFillPasswords",
      "-bool",
      "false",
    ],
    { stdio: "inherit" }
  ),
  "exit"
);
// Async, so the version proxy below keeps answering while Maestro runs.
async function maestro(target, vars, options = []) {
  const args = Object.entries(vars).flatMap(([name, value]) => ["-e", `${name}=${value}`]);
  const [code] = await once(
    spawn(
      "maestro",
      [...(env.NORISH_SIMULATOR ? ["--udid", simulator] : []), "test", ...options, ...args, target],
      { stdio: "inherit" }
    ),
    "exit"
  );

  if (code !== 0) throw new Error(`Maestro exited with ${code}`);
}

// The throwaway server behind a proxy that reports a version too old for the app while `tooOld` is
// set, which the flows switch on the control port (`/old`, `/real`). Everything else is forwarded.
const OLD_SERVER_VERSION = "0.1.0";
let tooOld = false;
const versionProxy = createServer((request, response) => {
  if (tooOld && request.url?.startsWith(`${backend.pathname.replace(/\/+$/, "")}/api/v1/health`)) {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({ status: "ok", version: OLD_SERVER_VERSION, parser: { status: "ok" } })
    );

    return;
  }

  const upstream = httpRequest(
    {
      host: backend.hostname,
      port: Number(backend.port || 80),
      path: request.url,
      method: request.method,
      headers: { ...request.headers, host: backend.host },
    },
    (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    }
  );

  upstream.on("error", () => {
    response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
});

versionProxy.on("upgrade", (request, socket, head) => {
  const upstream = net.connect(Number(backend.port || 80), backend.hostname, () => {
    const headers = { ...request.headers, host: backend.host };

    upstream.write(
      `${request.method} ${request.url} HTTP/1.1\r\n` +
        Object.entries(headers)
          .map(([name, value]) => `${name}: ${value}`)
          .join("\r\n") +
        "\r\n\r\n"
    );
    upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});
versionProxy.listen(Number(env.NORISH_OLD_SERVER_PORT), LOOPBACK);
// A provider this server lists as OAuth, for the Sign-in failed flow's deep link.
const oauthProvider = (await trpc("config.authProviders")).providers.find(
  (provider) => provider.type === "oauth"
);

if (!oauthProvider)
  throw new Error(`${server} lists no OAuth provider for the Sign-in failed flow`);

const appVersion = JSON.parse(
  readFileSync(path.join(flows, "../../../package.json"), "utf8")
).version;
// The app's minimum, as in src/features/auth/utils/server-version.ts.
const minimumVersion = appVersion.replace(/^(\d+\.\d+)\..*$/, "$1.0");
// English copy the flows assert, from the catalogue so a rewording stays in step.
const messages = (file) =>
  JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, `../../../packages/i18n/src/messages/en/${file}.json`),
      "utf8"
    )
  );
const { signup, signInFailed, updateServer } = messages("auth");
const recipes = messages("recipes");

const vars = {
  NORISH_SERVER_URL: server,
  NORISH_SERVER_HOST: backend.host,
  // The version proxy: the real server's address, until `/old` makes its version check say too old.
  NORISH_VERSION_PROXY_URL: `http://localhost:${env.NORISH_OLD_SERVER_PORT}${server.slice(backend.origin.length)}`,
  NORISH_VERSION_PROXY_HOST: `localhost:${env.NORISH_OLD_SERVER_PORT}`,
  NORISH_OLD_SERVER_VERSION: OLD_SERVER_VERSION,
  NORISH_OAUTH_PROVIDER_ID: oauthProvider.id,
  NORISH_COPY_SIGN_IN_FAILED_TITLE: signInFailed.title,
  NORISH_COPY_SIGN_IN_FAILED_NAMED: signInFailed.description.replace(
    "{provider}",
    oauthProvider.name
  ),
  NORISH_COPY_SIGN_IN_FAILED_UNNAMED: signInFailed.descriptionUnnamed,
  NORISH_COPY_UPDATE_SERVER_TITLE: updateServer.title,
  NORISH_MINIMUM_SERVER_VERSION: minimumVersion,
  NORISH_COPY_PASSWORD_MISMATCH: signup.errors.passwordMismatch,
  NORISH_EMAIL: env.NORISH_EMAIL,
  NORISH_PASSWORD: env.NORISH_PASSWORD,
  // The proxy forwards bytes, so a base path stays on the address the app is given.
  NORISH_PROXY_URL: `http://localhost:${env.NORISH_PROXY_PORT}${server.slice(backend.origin.length)}`,
  NORISH_PROXY_CONTROL_URL: `http://localhost:${env.NORISH_PROXY_CONTROL_PORT}`,
  // The recipe page the import flows read; the server fetches it, never the app.
  NORISH_IMPORT_URL: `http://127.0.0.1:${recipePage.address().port}/recipe`,
  NORISH_NOT_A_RECIPE_URL: `http://127.0.0.1:${recipePage.address().port}/notes`,
  NORISH_IMPORT_NAME: PAGE_NAME,
  NORISH_COPY_NOT_A_RECIPE: recipes.toasts.notARecipe,
};

// These check the Duo's side bar, which other iPhones lack; a flow named on the command line still runs.
const skipDuo = !only && !onDuo;

if (skipDuo) console.warn("Not an iPhone Duo: leaving out the flows tagged duo-only.");

try {
  for (let run = 0; run < repeat; run++) {
    await maestro(only ?? flows, vars, skipDuo ? ["--exclude-tags", "duo-only"] : []);
  }
  proxy.close();

  if (!only) await maestro(path.join(flows, "old-server"), vars);
} catch (error) {
  console.error(error.message);
  // Not the error's own code: a failed spawn's is a word, which left the exit at 0.
  process.exitCode = 1;
} finally {
  control.close();
  recipePage.close();
  versionProxy.close();
  await ai.stop();
  if (!registrationWasOpen) {
    const closed = await setRegistration(false).catch(() => null);

    console.log(
      closed?.ok
        ? `Closed registration on ${server} again.`
        : `Could not close registration on ${server}: close it again by hand.`
    );
  }
  await stopServer();
  process.exit();
}

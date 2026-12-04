# 19: `MAX_REQUEST_BODY_SIZE`

**What to build:** an optional limit on requests that aren't file uploads. A recipe's text and a grocery list have no limit of their own, so today one can be as large as the biggest upload.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `MAX_REQUEST_BODY_SIZE` in `packages/config/src/env-config-server.ts`, in bytes, optional. Unset means today's behaviour, so no self-hosted instance is affected.
- [ ] `capRequestBody` (`packages/api/src/startup/request-body-cap.ts`) applies it to every body that isn't `multipart/form-data`, declared or chunked. Uploads keep their own limit.
- [ ] **What the visitor sees:** an error, and the change isn't queued. Today a 413 that isn't JSON (`capRequestBody`'s, or a proxy's) has no status in `httpStatusOf` (`packages/shared/src/lib/trpc-errors.ts`), so it counts as an unreachable server: the change is queued as offline and blocks the Outbox at every replay. A non-JSON 413 and 429 keep their status, as the 504 does in `gatewayTimeoutFetch`. A 413 is then final and a 429 is retried. A 502 and 503 stay "unreachable".
- [ ] A refused body's 413 reaches the client: `refuse` destroys the request once the answer is sent, which can reset a client that's still uploading.
- [ ] **Tests:**
  - a non-JSON 413 isn't queued, and a queued change that gets one leaves the Outbox's front
  - a non-JSON 429 is retried, and doesn't turn the app Offline
  - an oversized JSON body is refused, declared and chunked
  - a multipart upload above the limit passes
  - unset, a large JSON body passes as before
- [ ] `.env.example`, the file size table in `server-runtime.md`, and one release note line.

Accepted: a body labelled multipart may be as large as an upload. It's behind sign-in and counted per IP, and 51 MB on the demo.

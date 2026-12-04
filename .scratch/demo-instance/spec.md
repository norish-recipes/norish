# Demo Instance

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-11-30. It replaces the read-only demo spec dropped in 7f3ced4e6.

- **Vocabulary:** CONTEXT.md's **Demo Instance**.
- **Target Version:** 0.28.0-beta (_assumption_: the open rc branch).
- **Tickets:** in `issues/`. Tickets 01-04 harden every instance and come first, as separate commits in the same PR. The landing work waits on its canvas session (ticket 10). Mobile is in scope throughout.

## Problem Statement

Someone curious about Norish has to self-host it before they can try it, and Apple's TestFlight reviewers need a working server and a login before they can review the iPhone app. The code isn't ready to face the public. Any visitor on a shared account could delete it or change its password. Uploads are read whole into memory before any size check. Archive imports have no zip-bomb limits. yt-dlp downloads have no timeout or size cap.

## Solution

A public **Demo Instance** at demo.norish.dev, switched on with `DEMO_MODE=true`. Anyone signs in to one shared member account (the login comes prefilled) and can use Norish as a member would: import recipes (AI and video included), plan meals, use groceries. Every hour a host cron restores a curated set of recipes. Actions that would lock the next visitor out or reach beyond the instance are refused with "Not available in the demo." Per-IP limits stop scripts from flooding it. App Review uses a separate, temporary normal instance at flight.norish.app, because the demo refuses account deletion, which Apple checks (ticket 14).

## Decisions

### Hardening for every instance (tickets 01-04)

- **Body cap:** the custom server refuses a request whose `Content-Length` is larger than the largest configured upload limit (the video limit plus a margin), and aborts a streamed body once it passes that size. The WebSocket `maxPayload` becomes 1 MB. No new env var.
- **Image import:** `recipes.importFromImages` checks each file's size against `MAX_IMAGE_FILE_SIZE`, the count against `MAX_OCR_FILES`, and the type by magic bytes. It is refused when AI is off.
- **Archives:** at most 10,000 entries and 2 GB decompressed, counted while extracting (not trusted from the header). Nested zips count toward the same budget, and Paprika's `gunzip` gets `maxOutputLength`. These are constants.
- **yt-dlp:** gets a timeout and `--max-filesize` taken from the video limit. It works as before otherwise, and a page's JSON-LD video is still downloaded on import.
- **`ENABLE_REGISTRATION`:** deleted. Nothing has read it since 0.26. Registration is the admin switch "Allow new user registration".
- **Embedded and linked videos:** yt-dlp's traffic goes through a checkpoint inside Norish that applies the private-address guard to every connection, redirects included (ticket 18). On every instance.
- **Request size:** `MAX_REQUEST_BODY_SIZE`, an env variable in bytes for every request that isn't a file upload. Unset by default, so self-hosted instances keep today's behaviour (ticket 19).
- **Compose example:** only Norish's port is published; Postgres is internal like the rest (ticket 20).
- **CalDAV:** unchanged on normal instances (no private-address guard). It is refused on a Demo Instance instead.

### What a Demo Instance refuses

- **Flag:** `DEMO_MODE`, an env flag in the server config, off by default. Web and mobile learn it from the server config they already read, so one image serves every instance.
- **Refused for the shared account**, on the server, with a demo-specific error code:
  - delete account, change password, revoke sessions
  - link or unlink a sign-in method, API keys, site auth tokens
  - change name or avatar
  - leave household, household-share invites
  - CalDAV, all of it
  - uploading your own video file. Video import from a link still works.
  - creating or reactivating a share link: it would be a public page on our domain
  - manual AI runs: any enrichment run by hand (recipe image generation included), and a draft icon for a single food
- **Auth endpoints are a whitelist** (2026-12-03, replacing the refused list): a visitor gets sign in, sign out and read session. `/list-sessions` had slipped through and returned every visitor's IP address, browser and session token.
- **Public API:** everything under `/api/v1` is refused except the health checks.
- **Client:** web and mobile show the toast "Not available in the demo." for the demo code. Every button stays visible.
- **Admin:** the shared account is a plain member, so admin settings are already closed to it. The admin account lives in its own household, with a password only the maintainer knows.

### Rate limits

- Demo only, per client IP, counted in a Valkey fixed window (`consumeFixedWindow`).
- **Imports and uploads:** 20 an hour.
- **Every other mutation:** 300 an hour. Shop search, a query that makes the server visit another site, counts here too. Other queries aren't limited in Norish; the reverse proxy limits requests per IP.
- **No limit for the whole demo:** Mike found it too much (2026-12-03). A VPN gets a fresh per-IP allowance; that's accepted, and the OpenAI limit caps what it can cost.
- Normal instances get no limit, because the Outbox replays every queued change at once after an offline stretch.
- The real IP comes from `TRUSTED_PROXIES`, set to the sponsor's reverse proxy.

### Login

- **Shared account:** `demo@norish.dev` / `demodemo`, a plain member.
- **On a Demo Instance:** the web and mobile login comes prefilled, with one line: "This demo resets every hour." There's no banner inside the app.

### Reset

- **Script:** `tooling/demo/reset.sh`, run from a cron on the sponsor's host at the top of every hour. Its steps:
  1. stop the app
  2. restore the `pg_dump`
  3. replace the uploads volume from the snapshot, which carries `uploads/.norish/` and so the matching Master Key
  4. flush Valkey
  5. start the app again
- Boot runs migrations, so a dump from an older release upgrades on every restore. Visitors get signed out at each reset.
- On a Demo Instance, boot skips the catalogue refresh and none of the nightly jobs are scheduled.
- **Snapshot:** the same script makes it from a local instance.

### The demo set and AI

- **Recipes:** recipes only, imported from popular sites with AI on, so the ingredient icons get drawn. Each keeps its source link. The set lives on the server, not in the repo.
- **AI settings in the dump:**
  - AI on, with `alwaysUseAI` off
  - every automatic enrichment off, allergy detection included
  - automatic ingredient work: only "Draw missing icons" on
  - no Decision Model
  - video parsing and transcription on, with `maxLengthSeconds` 180 and the video size limit at 50 MB
- **Spend cap:** one OpenAI account with prepaid credit, auto-recharge off and a hard limit of $6 a month on its project, running the cheapest text, vision, image and transcription models. The balance is the hard cap. When it runs out, imports fall back to the parser without AI.
- **Icons:** drawn again after each reset. That's accepted.

### Hosting

The sponsor's server (4 CPU, 4 GB RAM, 50 GB disk) runs the stock compose file with `DEMO_MODE=true`. The sponsor sets it up, and we point DNS at it. There's no Cloudflare in front of it.

The sponsor is Simafri (managed VPS). By its terms and product page it updates the system, monitors the machine and backs it up nightly, keeping backups for seven days, so visitors' data can outlive the hourly reset there. Mike is the operator. The privacy page says so (ticket 21).

### TestFlight

- **Build:** we build locally with `eas build --platform ios --local` and upload with `eas submit`.
- **Repo changes:**
  - `eas.json`, with the version kept remotely and `autoIncrement`
  - `ITSAppUsesNonExemptEncryption: false`
- **Developer account:** Mike's existing Individual membership. His company is an eenmanszaak, which Apple enrolls as an individual, so the seller name is his own.
- **App Store Connect:**
  - Privacy policy: a short page on the docs site.
  - Support URL: GitHub Issues.
  - Review notes: the review instance's URL and login.
- **Licence:** ships under AGPL, as Karakeep does.
- **Sign in with Apple:** not added. The demo shows only email and password.

### Landing

The landing, the demo and the first TestFlight build go out together. A canvas session (ticket 10) designs the hero buttons, "Try the demo" first and the iPhone beta beside it, and a section further down introducing both: no install, resets every hour, and the iPhone app on TestFlight connects to the demo. Every phone on the landing is retaken from the iOS app, on the demo set (ticket 15). The README gets one line. No credentials in either.

## Out of Scope

- A Cloudflare tunnel, or a CDN in front of the demo.
- A hosted version of Norish. Share links there need verified accounts, reporting, takedown and preferably their own domain, not a refusal. It gets its own spec.
- Blocking VPNs.
- A daily AI budget: the hourly reset clears Norish's counters.
- Storage quotas.
- Rate limits on normal instances.
- AI budgets in code (the later "assignable budgets").
- Pricing, paid upfront or IAP, and guideline 3.1.1.
- Sign in with Apple.
- One account per visitor.
- A banner inside the app.

## Further Notes

- **YouTube and Instagram** often block yt-dlp from datacenter IPs. Try one link of each from the sponsor's server before announcing the demo.
- **EU trader status (DSA):** a paid release has to declare it, and Apple then shows an address, phone number and email on the App Store page. Use the KvK business address. This is for the App Store release, not TestFlight.
- **Seed recipes** are other sites' text and photos, which is a deliberate choice.

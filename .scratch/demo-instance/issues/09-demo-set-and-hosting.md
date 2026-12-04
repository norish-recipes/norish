# 09: Build the demo set and bring up demo.norish.dev

**What to build:** the curated set, and the live instance on the sponsor's server. See the spec, "The demo set and AI" and "Hosting".

**Blocked by:** 01-08, 16-20, 22 and 23 in an image (an RC image will do)

**Status:** ready-for-human

- [ ] **OpenAI account:** its own project with a hard limit of $6 a month, prepaid credit, auto-recharge off, the cheapest text, vision, image and transcription models.
- [ ] **Local instance, flag off:**
  - create the admin account (with its own household) and `demo@norish.dev` / `demodemo` as a plain member
  - registration off
  - AI settings as in the spec: no automatic enrichment, only "Draw missing icons", no Decision Model, video with `maxLengthSeconds` 180 and 50 MB
  - Page Renderers: Obscura only. Chromium and the solvers check private addresses incompletely (ADR-0019).
  - a strong, unique password for the admin account
  - the demo account has no CalDAV config, API key, site auth token or share link
  - import popular recipes, then `reset.sh snapshot`
- [ ] **Sponsor:**
  - stock compose file with `DEMO_MODE=true`
  - `TRUSTED_PROXIES` set to their reverse proxy, which sends `X-Forwarded-For`
  - the hourly `reset.sh restore` cron line
  - DNS for demo.norish.dev pointed at it
  - in the compose file: a pinned image tag, memory limits, port 3000 on `127.0.0.1` if the proxy runs on the same host, `MAX_REQUEST_BODY_SIZE: 5242880`, `MAX_IMAGE_FILE_SIZE: 5242880`
  - requests and connections limited per IP in the reverse proxy. nginx, as a start: `limit_req_zone $binary_remote_addr zone=demo:10m rate=20r/s;` with `limit_req zone=demo burst=100 nodelay;`, and `limit_conn` 50. Traefik has it built in, Caddy needs a plugin. Also:
    - `limit_req_status 429;` and `limit_conn_status 429;`: nginx answers 503 by default, which the apps read as a server that's down
    - `/api/v1/health/` outside the limit: the apps ask it whether they're online
    - `/export/` at a few requests a minute: each one zips the whole library
    - `client_max_body_size 52m;`: nginx's default of 1 MB refuses photos
    - WebSocket upgrades passed on for `/trpc`
  - the host firewall blocks the containers from private and metadata addresses outside the compose network. With Docker that takes rules in `DOCKER-USER`; `ufw` doesn't see container traffic.
  - no `user:` on the norish service, or the restored uploads keep the wrong owner
  - the snapshot folder is readable by root only: it holds the Master Key and the encrypted OpenAI key
- [ ] **Operations:** Mike has SSH and can stop the demo; an uptime alert on `/api/v1/health/ready` (Postgres and Valkey too), since a failed reset leaves the app stopped. Its threshold allows for the hourly restart.
- [ ] **From the server:**
  - one YouTube and one Instagram video import work
  - a refused action shows the toast, and `/api/auth/list-sessions` is refused
  - from outside, only the proxy's ports answer
  - the reset at the top of the hour brings the set back

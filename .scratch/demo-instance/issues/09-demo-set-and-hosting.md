# 09: Build the demo set and bring up demo.norish.dev

**What to build:** the curated set, and the live instance on the sponsor's server. See the spec, "The demo set and AI" and "Hosting".

**Blocked by:** 01-08 released in an image

**Status:** ready-for-human

- [ ] **OpenAI account:** prepaid credit, auto-recharge off, the cheapest text, vision, image and transcription models.
- [ ] **Local instance, flag off:**
  - create the admin account (with its own household) and `demo@norish.dev` / `demodemo` as a plain member
  - registration off
  - AI settings as in the spec: no automatic enrichment, only "Draw missing icons", no Decision Model, video with `maxLengthSeconds` 180 and 50 MB
  - import popular recipes, then `reset.sh snapshot`
- [ ] **Sponsor:**
  - stock compose file with `DEMO_MODE=true`
  - `TRUSTED_PROXIES` set to their reverse proxy, which sends `X-Forwarded-For`
  - the hourly `reset.sh restore` cron line
  - DNS for demo.norish.dev pointed at it
- [ ] **From the server:**
  - one YouTube and one Instagram video import work
  - a refused action shows the toast
  - the reset at the top of the hour brings the set back

# 04: Delete `ENABLE_REGISTRATION`

**What to build:** remove the env flag nothing has read since 0.26 (`packages/config/src/env-config-server.ts:159`). Registration is the admin switch "Allow new user registration".

**Blocked by:** none

**Status:** done

- [x] The declaration is gone, and no current doc or `.env.example` mentions it. Versioned docs stay as they are.
- [x] Gates green.

## Comments

Only the declaration existed; the `enableRegistration` E2E helper calls the admin setting and stays.

### Review (629488b8c..f782b5b27, with the release notes and docs for tickets 01-04)

- fix: release-notes wording (internal terms cut, image import in its own bullet), by the docs writer.
- reject: bytes buffered while the limit lookup is pending. Next is gated, so stream backpressure bounds them, and they are counted.
- reject: folders not counted and the 100 MB per-file cap are review decisions from ticket 02; GB versus GiB is not worth a docs line.
- reject: a later JSON-LD video candidate is still tried after a failed one. Unchanged, and the import still proceeds.
- reject: the 1 MB WebSocket limit in the notes. Clients send only cursor-sized subscription messages.
- reject: the limits appear on two docs pages and in the notes; each is where a reader looks.
- ask: an archive refused by the body cap gets a bare 413, not the translated "Archive too large" toast. With the ticket 01 ask about the archive ceiling.

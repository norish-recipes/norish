# 21: Privacy page: operator, hosting and contact

**What to build:** the Demo Instance part of `apps/docs/docs/privacy.md` names who runs it, who hosts it and how to reach them.

**Blocked by:** none

**Status:** ready-for-human

- [ ] **Mike:** create `privacy@norish.dev`. On 2026-12-03 `norish.dev` had no mail records. Its DNS is at Cloudflare, so Email Routing can forward it. Send a test mail.
- [ ] **Mike:** ask Simafri (support@simafri.com):
  - how long server logs are kept
  - whether it offers a data processing agreement. Its privacy policy and VPS terms mention none; the General Terms weren't read.
  - where the server and backups are
- [ ] Add to the page, once the address works:

  > The Demo Instance is operated by Mike van Es. Its server is hosted and managed by [Simafri](https://www.simafri.com/en/managed-vps/).
  >
  > When you visit the Demo Instance, it processes your IP address and browser details to keep you signed in, prevent abuse and secure the server. This is needed to run and secure the demo (our legitimate interest). Norish removes this data, and anything you entered, at the hourly reset. Simafri backs up the server every night and keeps those backups for seven days, and it may keep its own server logs. See [Simafri's privacy policy](https://www.simafri.com/en/privacy-policy/).
  >
  > Text, photos and audio from recipes you import may be sent to OpenAI for processing. Simafri and OpenAI are US companies, so your data may be processed in the United States.
  >
  > For privacy questions or to report content, email privacy@norish.dev.

- [ ] The text replaces what the page already says on the same points (the AI provider line, the GitHub Issues contact, and "the only server operated by the Norish project", which names another operator).
- [ ] Docs build green.

Simafri's policy is about its own website and gives no retention period. "Seven days" is from its managed VPS page. Simafri is a trade name of Sels de Rehy, LLC (Delaware, US).

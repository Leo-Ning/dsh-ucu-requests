# Changelog

## 0.1.0 — First public release (2026-12-31)

The first public release of the DeepSeek Harness plugin for UCU requests.

### Highlights

- **UCU request cards in DSH**: pending UCU requests appear in the DSH conversation composer area, with action buttons taken from UCU's `actions` definition. Multiple requests can be browsed; closing or collapsing the card never answers the request.
- **Action and password relay**: chosen actions are sent back to the local UCU; actions that require a password show an in-card masked password form. Passwords are forwarded only to the local UCU, cleared immediately after submit, and are never saved, logged, broadcast, written to the conversation, or placed in a URL.
- **Automatic screenshots**: when UCU marks a request with `hasScreenshot=true`, the screenshot is requested and shown inline. Screenshots are held only in page memory and are not persisted.
- **Session-aware display**: requests with a known DSH session appear only in that session; sessionless host/system requests appear in the current conversation and the home fallback. Requests from a shared `ucu mcp` process are attributed to a session when exactly one DSH session is running an `mcp__ucu__*` call.
- **Push notifications and navigation**: new visible requests trigger a generic notification through the local `dsh-zen-remote` Web Push gateway when available. The payload contains no UCU title, body, actions, password, screenshot or origin; owned requests include a session route and `#ucu-request` marker so the plugin client can open the session on tap.
- **Auto-wake**: after a known-session request finishes (`callWaiting=false`), the plugin can send a fixed content-free prompt back to that session so the agent can re-check UCU.
- **Settings**: plugin row setting for `onlyDshRequests`, plus input validation and bounds for reconnects, terminal transcript retention, screenshot size/timeouts, message line size and password length.
- **Bilingual UI**: Chinese and English locale strings, DSH theme tokens, and accessible card/password/action interactions.

### Requirements

- macOS.
- [UCU](https://github.com/aha-duoduoduo/UCU) v0.5.1 or newer (v0.5.0 has been observed compatible). UCU is required; this plugin does not implement computer-use actions itself.
- DeepSeek Harness 0.4.0-rc.1 or newer (tested with 0.4.0-rc.2).
- Optional: `dsh-zen-remote` and a paired push-enabled device for phone notifications.

### Known limitations

- No persistent request history; state is held in memory by the running DSH Host.
- No Face ID / Keychain password custodian. Choosing UCU's own “always” option may store a password in the macOS Keychain under UCU's control.
- Non-loopback plain HTTP, loopback HTTP with remote authorities enabled, and TLS-terminating reverse proxies are read-only for answers and passwords.
- Automatic wake requires a concrete DSH session; sessionless requests are not woken.
- Multiple DSH Hosts may display the same request; UCU accepts the first answer and this plugin does not deduplicate across Hosts.
- The automated test suite uses a fake UCU and fake agent. Real macOS prompt behavior depends on the macOS/UCU version and granted permissions.
- Notification tap navigation requires the DSH PWA to load the current plugin client; if it still opens only the home page, close and reopen the PWA.

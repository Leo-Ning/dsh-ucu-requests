# Development notes

This repository is the public, standalone distribution of the DSH UCU requests plugin. The user-facing description, installation steps and troubleshooting are in [../README.md](../README.md). The behavioral reference is in [DETAIL.zh.md](DETAIL.zh.md) / [DETAIL.md](DETAIL.md).

## Runtime shape

- **Host** (`index.js`, `lib/`):
  - Starts and supervises `ucu requests --env DSH_SESSION_ID --env DSH_UCU_ORIGIN`.
  - Owns all UCU state in memory: request records, revisions, action lock, answer transport policy, screenshot fetching, push notifier, auto-wake and settings.
  - Exposes owner-only DSH Remote methods and a state stream to the Client. It does not register a new network listener and does not expose UCU request content to agent tools.
  - Provides the `ucu-requests` plugin row (`cordis.patch.yml`).
- **Client** (`client.js`):
  - Registers the request card in DSH's question-composer takeover seat, with a fallback card for pages without a conversation.
  - Sends explicit action / password / screenshot / retry intents through the Host bridge; never calls UCU directly.
  - Handles notification-click and cold-start URL navigation with `uiWorkspace.openSession`.
- **Protocol** (`typert.js`): hand-written Typert Remote declarations for the Host bridge.

### Source map

```text
index.js                  Host plugin entry and wiring
client.js                 DSH Client plugin (React UI)
typert.js                 Remote schema/type declarations
cordis.patch.yml          DSH bundle row
lib/config.js             config defaults and UCU path discovery
lib/supervisor.js         ucu requests child process lifecycle
lib/codec.js              protocol codec
lib/service.js            owner-only Remote service
lib/store.js              request state and owner attribution
lib/session-attribution.js active MCP call → session tracker
lib/hub.js                watch snapshot stream
lib/coordinator.js        answer lock / revision checks
lib/screenshots.js        PNG validation and screenshot fetching
lib/notifications.js      generic local push notifications
lib/wake.js               content-free auto-wake
lib/preferences.js        onlyDshRequests persistence
lib/diagnostics.js        bounded, redacted diagnostics
lib/logger.js             redacted logger
```

## Request ownership

DSH's bash/shell tools get a per-session `DSH_SESSION_ID`, but the `ucu mcp` MCP child process is shared across sessions and has only static environment variables. The active UCU MCP row should therefore set `DSH_UCU_ORIGIN=1`; the plugin uses that marker to identify requests coming from DSH's shared MCP process.

For a request with only `DSH_UCU_ORIGIN`, the Host tracks `session/event` `tool/call` and `tool/result` events for `mcp__ucu__*` calls. If exactly one session has an active UCU MCP call when the request arrives, that session becomes the request's owner; otherwise the request is sessionless. The ownership is used only for display and notification routing. It does not grant permissions, change answer transport policy, or enable auto-wake for MCP-only requests.

System requests, unattributed requests and requests with no unique active session are displayed globally (current conversation and home fallback). This is intentional.

## Security invariants

- Passwords travel only from the Client to Host memory to the local UCU child's stdin. They are never persisted, logged, broadcast, appended to session history, included in URLs, or sent to a model.
- The Host validates owner identity and transport; UI hiding is not a security boundary.
- Answers/passwords are accepted only on local loopback without remote authorities, or direct DSH HTTPS. Other transports are read-only and return `insecure_transport`.
- Request bodies, screenshots, origins and `origin.env` values are not logged. Diagnostics keep only bounded counts/prefixes.
- Screenshots are validated (PNG structure/CRC/size/dimensions) and kept only in page memory.
- Push payloads contain generic copy, a fixed tag and optional session routing only.

See [DETAIL.zh.md](DETAIL.zh.md) / [DETAIL.md](DETAIL.md) for the full user-facing security and privacy explanation.

## Tests

Requires Node.js (developed and tested with Node 24). There are no npm dependencies.

```sh
npm test
# or
node --test test/*.test.mjs
```

The suite uses a fake UCU child process and fake Agent; it does not trigger real macOS prompts or real passwords. It covers the protocol codec, supervisor lifecycle, request store and ownership, answer coordination, transport policy, screenshot validation/caching, notifications, auto-wake, preferences, and Client ordering/UI logic.

Manual testing against a real UCU installation should use a harmless request (for example a test `ask_user`) and should leave no pending UCU requests behind. Real system permission prompts, password success/always-save and auto-wake depend on the local macOS/UCU version and granted permissions.

## Compatibility

- Target: DeepSeek Harness `^0.4.0-rc.1`; currently tested with DSH `0.4.0-rc.2`.
- macOS only (tested on macOS 27.2.1, Apple Silicon).
- UCU `requests` protocol: target v0.5.1+ (v0.5.0 observed compatible).
- Optional push notifications require `dsh-zen-remote` running locally and a paired device with push enabled.

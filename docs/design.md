# Detailed design

**Status as of 2026-11-28.** This document describes the whole system: the
processes, the three protocol boundaries, the command engine, the browser and
tab model, both engines, and the tests that hold them together. The topic
documents it links to go deeper on security, testing, the native engine's
internals and the migration.

## 1. What the product is

Browser MCP is a bridge between an AI app and the user's own Chromium browser.
The app gets one MCP tool, `browser`, and uses it to open pages, click, type,
read the accessibility tree, inspect network traffic, take screenshots and save
files — in the user's normal profile, with their logins, without a bundled or
headless browser.

### Constraints that shape the design

| Constraint                     | Consequence                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| No hosted component            | Everything runs locally; the daemon binds `127.0.0.1` only                                |
| The user's real profile        | Browser access must go through an extension and `chrome.debugger`, not an external driver |
| Several AI apps at once        | A small per-app process is split from one per-user daemon                                 |
| The extension owns the browser | It enforces every tab rule itself, whatever the daemon asks                               |
| Chromium only                  | Firefox and Safari have no equivalent `debugger` API                                      |
| Page content is untrusted      | Page text is data; a page can never add a line to the command script                      |
| One tool, many steps           | A call carries a script of commands, so a workflow needs one round trip, not one per step |

Non-goals: replacing the extension, changing the MCP tool schema, or making the
native Go engine the default before parity is demonstrated.

## 2. Process model

```text
AI app (Claude Code, Cursor, VS Code, Claude Desktop…)
   │  stdio · MCP (initialize, tools/list, tools/call)
   ▼
Thin process  (@browsermcp/mcp, dist/index.js)          one per AI app
   │  ws://127.0.0.1:<port>/client?token=…
   ▼
Daemon        (Node dist/daemon.js, or browsermcpd)     one per user
   ├─ relay: loopback HTTP + WebSocket, Host/token/Origin checks
   ├─ sessions: one per thin process
   ├─ browser registry: up to 8 profiles, public tab IDs, claims
   ├─ command engine: parser, snapshots, locators, actions, output policy
   ├─ client protocol: tools/list, tools/call, readFile, writeFile
   └─ pairing identity: ECDSA P-256 and the six-digit code
   │  ws://127.0.0.1:<port>/extension
   ▼
Extension MV3 (apps/extension, built on @browsermcp/extension-core)
   │  chrome.debugger
   ▼
The user's tabs
```

| Process      | Lifetime                                                 | Job                                                                                                                          |
| ------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Thin process | one per AI app                                           | Speaks MCP over stdio, starts or replaces the daemon, forwards `tools/list` and `tools/call`, serves the app's file requests |
| Daemon       | one per user; exits 10 minutes after the last app leaves | Owns the loopback port, sessions, browser slots, pairing and the command engine                                              |
| Extension    | the user's browser                                       | Relays `chrome.debugger`, enforces the tab rules, pairs with the daemon, shows the popup and badge                           |

The thin process never talks to Chromium and never imports the relay, Playwright
or the engine. The engine is what parses and runs a command script.

### Ports

The daemon binds the first free port of `9010`, `9011`, `9012`, or the one given
with `--port <n>` (the extension's settings must name the same port). Port
`9009` belongs to 0.1.x servers: the extension only probes it to recognise an
outdated server and answer with an update message.

### State on disk

Everything lives in `~/.browsermcp/` (`BROWSER_MCP_HOME` overrides it), owned by
the user and mode 0700:

| File                 | Mode | Contents                                             |
| -------------------- | ---- | ---------------------------------------------------- |
| `daemon.json`        | 0600 | port, pid, version, client token                     |
| `daemon-<port>.json` | 0600 | the same, when `--port` is used                      |
| `identity.json`      | 0600 | base64 SPKI public key and PKCS #8 PEM private key   |
| `daemon.log`         | —    | structured log                                       |
| `dev-extension-ids`  | —    | extra extension IDs the daemon accepts, one per line |

`identity.json` is created atomically so two daemons starting together agree on
one key. It is the pairing key: losing it makes every browser pair again.

## 3. Packages

| Path                      | Package                      | Responsibility                                                                                                                             |
| ------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/protocol`       | `@browsermcp/protocol`       | The extension↔daemon contract: frames, ports, close codes, pairing payload and code, `PRODUCT_NAME`, shared messages                       |
| `packages/mcp`            | `@browsermcp/mcp`            | The thin process, the Node daemon, the relay, the TypeScript command engine and the `browser` tool                                         |
| `packages/extension-core` | `@browsermcp/extension-core` | Browser control for a Chromium extension's background, plus content-script and popup entry points. Source, not built: extensions bundle it |
| `apps/extension`          | `@browsermcp/extension`      | "Browser MCP (self-built)": extension-core plus a popup, in English                                                                        |
| `go/`                     | `browsermcpd`                | The Go daemon, the native Go engine, and the Go front door that can proxy to a Node worker                                                 |

The repository is a pnpm workspace. Nothing here imports anything but the
`@browsermcp/*` packages and npm packages, and a fresh clone installs,
typechecks, tests and builds on its own.

## 4. Protocol boundaries

All three are JSON, all local. The Go code reproduces the existing bytes; it
does not define a new contract.

### 4.1 MCP over stdio — AI app ↔ thin process

The thin process serves `initialize`, `tools/list` and `tools/call` through the
MCP SDK. It also sends the `browser` tool definition and the tool instructions.
The definition is deliberately small: it lists the everyday commands with short
syntax and only names the rest, whose syntax `help <command>` prints. Every turn
pays for the definition again, so its size is a product decision, not an
afterthought.

### 4.2 Client RPC — thin process ↔ daemon (`/client?token=…`)

The thin process sends `hello` with protocol `1`, its version, its client name,
its capabilities, its pid and any extra extension IDs. The daemon answers
`welcome` with the same protocol, its version and a `sessionId`. After that both
sides exchange `{id, method, params}` requests and `{id, result}` /
`{id, error:{message}}` responses:

| Direction       | Method       | Params → result                            |
| --------------- | ------------ | ------------------------------------------ |
| client → daemon | `tools/list` | `{}` → `{tools}`                           |
| client → daemon | `tools/call` | `{name, arguments}` → MCP `CallToolResult` |
| daemon → client | `readFile`   | `{path}` → `{name, mimeType, base64}`      |
| daemon → client | `writeFile`  | `{path, base64, exclusive?}` → `{path}`    |

`readFile` and `writeFile` run where the AI app runs, so `~` and relative paths
resolve against its MCP roots. The engine asks for them only for `upload`,
`screenshot` (its `--path` and `--expect` files), `pdf`, `download`, `--image`
templates and `session save`/`restore`.

`/client` and `/shutdown` require the random token from `daemon.json`, compared
in constant time. A client newer than protocol 1 is closed with code `4001` and
reason `update-server`; the thin process then replaces the daemon.

### 4.3 Extension protocol — daemon ↔ extension (`/extension`)

The origin must be `chrome-extension://<32 characters>` with an allowlisted ID:
the Chrome Web Store ID, the self-built ID derived from the manifest `key`, an
ID in `BROWSER_MCP_EXTENSION_IDS`, or a line of `~/.browsermcp/dev-extension-ids`.

The extension probes `GET /browsermcp/status` on each port in turn (a CORS
request, so a missing daemon does not fill the extension's error log), then
opens the WebSocket and sends `hello` with a random 32-byte `challenge` and its
state.

#### Pairing

The daemon's key is ECDSA P-256. Its public key is sent as base64 SPKI; its
signature is base64 IEEE P1363 over SHA-256, which is what WebCrypto produces
and verifies.

1. `hello` (extension → daemon) carries the challenge.
2. `welcome` (daemon → extension) carries the public key, `pairingCommitment`
   (base64 SHA-256 of a fresh daemon nonce) and the signature over
   `browsermcp-pair-v1:<port>:<challenge>:<pairingCommitment>`.
3. The extension verifies the signature with the key it names, against the port
   it dialled. A program holding another relay port cannot relay the challenge
   to the real daemon and pass its signature back.
4. For a key the extension has not paired with, it sends `pairingNonce` with its
   own random nonce. The daemon answers `pairingReveal`; the extension checks
   the reveal against the commitment and treats a mismatch as untrusted.
5. Both sides compute
   `SHA-256("browsermcp-pair-code-v1:<publicKey>:<extensionNonce>:<daemonNonce>")`,
   take the first four bytes big-endian mod 1,000,000, zero-pad to six digits and
   show `482 913`. The user compares the popup's code with the one the agent
   shows and clicks **Allow**.

The order is what makes six digits enough: the daemon commits before it sees the
extension's nonce, and the extension sends its nonce before the daemon reveals.
A man in the middle cannot steer either side's code; each attempt shows a new
code and the chance of a match is one in a million.

Only after pairing does the extension expose tabs (`state.pairing: "paired"`).
Until then every request fails with `pairingRequiredMessage()`.

#### Requests, events and liveness

| Method                     | Params                                 | Result                                    |
| -------------------------- | -------------------------------------- | ----------------------------------------- |
| `attach`                   | `{tabId}`                              | `{targetInfo}` (Chrome's CDP target info) |
| `detach`                   | `{tabId}`                              | —                                         |
| `cdp`                      | `{tabId, sessionId?, method, params?}` | Chrome's CDP result                       |
| `createTab`                | `{url?, app}`                          | `{tabId}`                                 |
| `closeTab` / `activateTab` | `{tabId}`                              | —                                         |
| `groupTab`                 | `{tabId, app \| null}`                 | —                                         |
| `activity`                 | `{appId}`                              | —                                         |

Events: `cdpEvent` (`{tabId, sessionId?, method, params}`), `detached`
(`{tabId, reason}`), `state` (full tab list, paused, pairing, label,
lastFocusedAt), `tabAssigned`, `tabOpened`. The daemon pings every 20 s and the
extension answers `pong`; a connection that stops answering is closed.

Close codes:

| Code   | Reason                                                       |
| ------ | ------------------------------------------------------------ |
| `4001` | Unsupported protocol (`update-extension` or `update-server`) |
| `4002` | Too many browsers (at most 8 profiles)                       |
| `4003` | The daemon is exiting                                        |

### 4.4 CDP over the extension

`chrome.debugger.sendCommand` already returns the command's result, so the
extension's request/response pair is the correlation. The engine does not invent
a second CDP id space and there is no bridge process.

- The engine claims a tab with `attach`; `targetInfo.targetId` is Chrome's
  target ID.
- Commands go to the tab's main session with no `sessionId`.
- Out-of-process iframe events carry a `sessionId`; commands for those sessions
  send the same `sessionId` through the same tunnel.
- `Target.setAutoAttach` is requested best-effort on claim; targets that refuse
  it still work.
- Chrome reporting "not attached" marks the tab detached, so the next use claims
  it again.
- `Input.*` commands are serialized by the extension per tab.

## 5. Security model

The engine is trusted to drive the browser, not to read the user's secrets. Every
rule is enforced in the extension, because the extension is the side that holds
the browser's privileges.

| Control                         | Enforced by                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------ |
| Loopback only                   | `net.Listen("tcp", "127.0.0.1:…")` / `server.listen` on loopback               |
| No DNS rebinding                | `Host` must be `127.0.0.1`, `localhost` or `::1`                               |
| Token on `/client`, `/shutdown` | Constant-time comparison; no `Origin` header allowed                           |
| Extension origin                | `chrome-extension://<a-p>{32}` plus the ID allowlist                           |
| Pairing before tabs             | The extension withholds `state` until the key is paired                        |
| Stop / Resume                   | The extension detaches and pauses; the engine reports `PAUSED_MESSAGE`         |
| Incognito                       | Only when the user allowed the extension in incognito                          |
| Browser and extension pages     | `exposure.ts` hides `chrome://`, `edge://`, stores, extension pages, etc.      |
| Tab ownership                   | Agents close only tabs they opened; user tabs only after `tab select`          |
| Payload cap                     | 256 MB per WebSocket message                                                   |
| Files                           | Home 0700, JSON 0600, atomic writes; uploads and downloads under the MCP roots |

`packages/extension-core/src/background/cdp-policy.ts` refuses these from any
daemon, including raw `cdp` calls:

- cookie commands (`Network.getAllCookies`, `getCookies`, `setCookie(s)`,
  `deleteCookies`, `clearBrowserCookies`);
- `Network.clearBrowserCache` and `Network.loadNetworkResource`;
- `Target.*`, which would reach other tabs or the browser itself;
- the storage domains (`Storage.*`, `IndexedDB.*`, `CacheStorage.*`,
  `DOMStorage.*`).

The refusal is also why `download` falls back to an anonymous request for a
cross-origin file instead of a credentialled one. See
[security.md](security.md) for the full model, downloads/uploads and prompt
injection.

## 6. Command engine

### 6.1 One tool, one script

`browser` takes one string, `commands`, with one command per line. The engine
**parses every line before the first runs**, so a typo or a bad flag runs none of
the call. Steps then run in order and stop at the first error.

### 6.2 Output policy

- One `✓` line per action.
- A read prints its output below its line.
- On failure: `✗ step N: [class] message`, then `Steps N–M not run`, then a
  `Page:` trailer with the URL.
- Responses are capped at 80,000 characters, with part of the budget reserved
  for the status line and trailer.
- Error classes are stable: `[no-element]`, `[timeout]`, `[http]`, `[dialog-open]`,
  `[disconnected]`, `[refused]`, `[image-not-found]`, `[image-ambiguous]`,
  `[visual-diff]`.

The same policy is implemented in TypeScript (`packages/mcp/src/commands/output.ts`)
and Go (`go/internal/engine/output.go`).

### 6.3 Commands

The native engine defines 32 command entries, including `help` and the
capability-gated `cdp`. The TypeScript engine exposes the same observable
commands, except `session save`/`restore`, which is native-only:

| Group         | Commands                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------- |
| Navigate      | `goto`, `back`, `forward`, `reload`                                                       |
| Interact      | `click`, `hover`, `drag`, `scroll`, `fill`, `type`, `press`, `select`, `check`, `uncheck` |
| Files         | `upload`, `download`                                                                      |
| Wait/dialog   | `wait`, `dialog`                                                                          |
| Tabs/browsers | `tab`, `browser`                                                                          |
| Read          | `snapshot`, `find`, `get`, `eval`, `console`, `requests`, `request`                       |
| Capture       | `screenshot`, `pdf`                                                                       |
| Session       | `session save` / `session restore` (native engine only)                                   |
| Raw/CDP       | `cdp` (only with `--caps cdp`)                                                            |
| Help          | `help`                                                                                    |

### 6.4 Targets

A target is one of:

- a **ref** from `snapshot`, such as `e12`;
- a **locator**: `getByRole('button', { name: 'Submit' })`, `getByLabel('Email')`,
  `getByText('…')`, `getByPlaceholder('…')`, `getByAltText`, `getByTitle`,
  `getByTestId`, `locator('css')`, with `.first()`, `.last()`, `.nth(i)`,
  `.filter({ hasText })`, `frameLocator`, `contentFrame`;
- a **CSS selector** (quoted when it contains spaces).

Locators are resolved by a **whitelisted in-page evaluator**, not by executing
model-supplied code as a locator. This is the single most important security
decision inside the engine.

### 6.5 Snapshot refs

`Accessibility.getFullAXTree` is decoded into a tree. Nodes with a
`backendDOMNodeId` get refs `e1`, `e2`, … in document order. The tab keeps the
ref → backend node map. A main-frame navigation clears it, so a ref from an older
page fails instead of naming a different element. Resolution uses
`DOM.resolveNode {backendNodeId}`.

### 6.6 Actions

An action scrolls the element into view, checks that it is **visible, enabled and
uncovered** (naming what covers it), then dispatches input through
`Input.dispatchMouseEvent` / `Input.dispatchKeyEvent`. This ports Playwright's
actionability logic without taking Playwright as a dependency. Dialogs block
later steps until answered.

### 6.7 Sessions, locks, retries and budgets

- One **session** per thin process; calls in a session run one at a time.
- A **lock per tab** stops two sessions interleaving on the same tab.
- Claims are **single-flight**: concurrent uses of one tab share one attach.
- **Reads retry** (up to three attempts, 150 ms apart) after a re-attach or a
  timeout. **Writes retry once, only when the error is `[no-element]`**, because
  the action never reached the page and repeating it cannot submit twice.
- Every step has a deadline (30 s by default, `--timeout` per step);
  `BROWSER_MCP_CALL_BUDGET_MS` bounds the whole call.
- Idle tabs are released after 10 minutes.
- A response cap of 80,000 characters applies per call.

### 6.8 Image matching

`find --image <file>` and `click --image <file>` find a template picture (PNG or
JPEG) in the viewport and report or click its center. This reaches controls no
selector can name: a canvas, a closed shadow root, a cross-origin frame.

`go/internal/vision` scores normalized cross-correlation over a grayscale
pyramid, tries the common zoom and pixel ratios, treats a PNG's transparency as
a mask, and calibrates pixels against `innerWidth`. A strided coarse pass and a
halving refinement keep a find at tens of milliseconds and a miss under a
second. `--min-score` (0.9), `--nth` and `--in <target>` resolve ambiguity; two
equally good matches fail with `[image-ambiguous]` until one is chosen. Image
matching is native-only today.

## 7. Browser and tab model

- The daemon connects up to **8 browser profiles** at once. Each is a slot,
  identified by `browserId` or, for older extensions, by user agent and window
  IDs.
- Browser tab IDs only mean something inside one profile, so the daemon gives
  every tab a **public ID** that works across all of them. It uses Chrome's ID
  when free, otherwise a spare above 100000, and **retires IDs rather than
  reusing them** when Chrome renumbers tabs.
- A **claim** attaches the debugger and returns a CDP session. Releasing detaches
  it; a detach, close or disconnect drops the claim.
- A `state` event is authoritative for the tab list, but a new tab is assigned a
  public ID immediately so `goto` can use it before the extension reports it.
- New tabs open in the browser of the tab the session last used, or the one the
  user focused last. `browser use "<name>"` changes that; `tab new --browser`
  changes it for one tab.
- Agents open their own background tabs in a **tab group named and coloured per
  app**; a toolbar badge shows which app is acting.
- Pairing, Stop, activity and tab releases are **per browser**: one profile
  waiting for **Allow** does not stop agents in another.
- The extension's exposure rules decide which tabs exist for the daemon at all:
  no incognito unless allowed, no discarded tabs, no browser or extension pages,
  no extension stores, and local files only with file access.

The Go registry (`go/internal/browser`) is the native replacement for the Node
`RelayBackend` + `BrowserSlot`. It adds `unavailableReason()`, readiness (a
just-connected browser gets a short grace period to report its paired state),
Stop and browser selection.

## 8. Engines

The daemon has two implementations. Both speak the same extension protocol,
pair the same way and expose the same `browser` tool; the extension does not
know which one is running.

| Mode          | Daemon                        | Browser engine          | Enable                                                |
| ------------- | ----------------------------- | ----------------------- | ----------------------------------------------------- |
| Default       | Node (`dist/daemon.js`)       | TypeScript + Playwright | nothing                                               |
| Go front door | Go, proxying to a Node worker | TypeScript + Playwright | `BROWSER_MCP_DAEMON=go`                               |
| Native Go     | Go                            | Go                      | `BROWSER_MCP_DAEMON=go` + `BROWSER_MCP_ENGINE=native` |

### 8.1 Why a modular monolith

The daemon's work is one user's browser: a handful of connections, at most eight
profiles, one command at a time per tab. Splitting it into services would add
IPC and operational cost without buying throughput. The Go binary is divided
into packages with explicit interfaces, not processes.

### 8.2 Native Go packages

| Package              | Responsibility                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `internal/relay`     | Loopback HTTP/WS server, Host/token/Origin checks, payload cap, proxy or native hand-off        |
| `internal/client`    | `/client`: hello/welcome, `tools/list`, `tools/call`, `readFile`/`writeFile`, app naming        |
| `internal/extension` | One accepted extension connection: handshake, pairing, request correlation, events, ping, close |
| `internal/cdp`       | CDP over the extension: attach, commands, child sessions, event dispatch, detach                |
| `internal/browser`   | Slots, reconnect identity, public tab IDs, readiness, claims, tab actions                       |
| `internal/engine`    | Sessions and locks, 32 commands, accessibility snapshots, locators, actions, output policy      |
| `internal/pairing`   | ECDSA P-256 identity, signature (IEEE P1363), commitment, six-digit code, atomic key creation   |
| `internal/extproto`  | The extension↔daemon wire types                                                                 |
| `internal/daemon`    | Port election, `daemon.json`, idle exit, signals, engine wiring                                 |
| `internal/config`    | Home, `daemon.json`, tokens, package version                                                    |
| `internal/protocol`  | Paths, ports, product name, payload cap                                                         |
| `internal/proxy`     | Transparent WebSocket piping for the front door                                                 |
| `internal/worker`    | Starts and stops the Node engine worker (front-door mode only)                                  |
| `internal/vision`    | Grayscale template matching for `--image`                                                       |

`go/internal/pairing/identity_test.go` verifies the bytes against Node in both
directions: Node verifies a Go signature and derives the same SPKI, commitment
and pairing code, and Go signs with a Node-made key.

### 8.3 Measured difference

Medians of five runs; raw data and reproduction commands are in
[`docs/benchmarks/`](benchmarks/RESULTS.md).

| Metric                  | Node + Playwright | Native Go | Result          |
| ----------------------- | ----------------: | --------: | --------------- |
| Cold start to `/status` |           92.4 ms |   15.0 ms | 6× faster       |
| RSS at ready            |           69.2 MB |   11.2 MB | 6× smaller      |
| RSS after first RPC     |           83.5 MB |   17.4 MB | 5× smaller      |
| `fill` p50              |          276.9 ms |   10.0 ms | 27× faster      |
| `click` p50             |          568.9 ms |  217.1 ms | 2.6× faster     |
| `tab list` p50          |           48.2 ms |    7.6 ms | 6× faster       |
| `snapshotBig` p50       |           50.3 ms |  213.2 ms | **4.2× slower** |
| `findBig` p50           |           48.6 ms |  181.7 ms | **3.7× slower** |

The native engine removes Playwright's fixed per-call cost and keeps the idle
memory win while a client is connected. Large-page snapshots are slower because
Go's `encoding/json` decode of the accessibility tree costs more than V8's for
the 300-row fixture, and `find` takes a snapshot first. That regression, the raw
`cdp` session sharing, cross-origin `frameLocator`, and file-chooser uploads are
the open items that keep the native engine opt-in. The Node daemon remains the
default and the rollback path.

## 9. Extension internals

- **MV3**, built with WXT; the popup is React.
- `background/browser-control.ts` is the entry point (`addBrowserControl()`):
  state, badge, Stop/Resume, pairing, tab groups and exposure.
- `background/connection.ts` probes `/browsermcp/status` on each port, opens the
  WebSocket, handles `hello`/`welcome`, reconnects with backoff and answers
  pings. The background's alarm calls `watchdog()` every 30 s because timers stop
  with the service worker; `runtime.onStartup` calls `ensureRunning()`.
- `background/debugger.ts` owns `chrome.debugger` attach/detach per tab.
- `background/tab-groups.ts` gives each AI app a named, coloured tab group and a
  badge.
- `background/exposure.ts` decides which tabs the daemon may see.
- `background/cdp-policy.ts` refuses the CDP methods listed in section 5.
- `content.ts` exports `handleFrameRemovalRequests()`, which the extension
  declares for `<all_urls>` in all frames so it can remove other extensions'
  frames that block attaching; it idles until the background asks.
- `popup.ts` exports `useBrowserControl()` and `sendBrowserControlMessage()`.
- Every build has the same ID (`imlplcjlhgpajopdbpbngiadkcmdbgob`) from the
  manifest `key`, which the daemon accepts besides the Chrome Web Store ID.
- Extensions built on `extension-core` add their own behaviour as hooks
  (`onEvent`, `onActivity`), so browser control itself sends nothing anywhere.

## 10. Testing

| Layer         | Tool                                         | What it covers                                                                                  |
| ------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| TypeScript    | Vitest next to the code                      | Protocol, relay, engine, pairing code, hidden tabs, file handling                               |
| Go            | `go test -race ./...`, `go vet ./...`        | Engine, pairing (byte-compatible with Node), relay, integration, vision                         |
| Smoke E2E     | `pnpm smoke`                                 | Builds the development extension and the server, drives the real extension in headless Chromium |
| Browser suite | `pnpm test:browser` / `tests/browser/run.sh` | 34/34 on native, 32/32 on Node (tests 25–26 are native-only image matching)                     |
| Benchmarks    | `pnpm bench`                                 | Per-command latency and daemon lifecycle, with JSON output                                      |

Test discipline: never bind or connect to ports `9009–9012` or touch
`~/.browsermcp`. Tests use random ports, `--port` and a temporary
`BROWSER_MCP_HOME`, and stop only processes they started.

The browser suite is the contract that survives the two engines: it drives the
tool over stdio as an AI app does and checks observable behaviour, not internals.

## 11. Operational controls

| Variable                           | Effect                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `BROWSER_MCP_DAEMON=go`            | Run the Go daemon (front door)                                                            |
| `BROWSER_MCP_ENGINE=native`        | With the Go daemon, use the native Go engine                                              |
| `BROWSER_MCP_GO_DAEMON`            | Path to the `browsermcpd` binary, when it is not in the package's `bin/`                  |
| `BROWSER_MCP_HOME`                 | State directory instead of `~/.browsermcp`                                                |
| `BROWSER_MCP_EXTENSION_IDS`        | Extra extension IDs the daemon accepts (comma-separated)                                  |
| `BROWSER_MCP_ALLOW_DOMAINS`        | Opt-in allowlist for `goto` and `tab new`; other hosts fail with `[refused]`              |
| `BROWSER_MCP_CONFIRM=1`            | Opt-in confirmation mode: commands that change a page report instead of acting            |
| `BROWSER_MCP_CALL_BUDGET_MS`       | Upper bound for a whole call                                                              |
| `BROWSER_MCP_TRACE_DIR`            | Append one JSON line per call to `calls.jsonl` (page text included; 0600 under 0700)      |
| `BROWSER_MCP_IDLE_EXIT_MS`         | Keep the daemon warm longer; `0` keeps it alive indefinitely                              |
| `BROWSER_MCP_PRELOAD_PLAYWRIGHT=1` | Node daemon only: load Playwright at startup, trading idle memory for a faster first call |
| `BROWSER_MCP_PREWARM_BROWSER=1`    | Node daemon only: connect Playwright as soon as a browser connects                        |

## 12. Known deviations and open work

| Area                         | Deviation                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Raw `cdp`                    | Shares the tab's debugger session; there is no separate CDP session per caller      |
| `frameLocator`               | Cross-origin frames are not fully supported                                         |
| Large-page `snapshot`/`find` | Native engine is 3.7–4.2× slower than Playwright (JSON decode)                      |
| `upload`                     | File inputs only; a file chooser opened by a click is not intercepted               |
| `--image`, `session`         | Native engine only                                                                  |
| Browsers                     | Chromium only; Firefox and Safari have no `debugger` equivalent                     |
| Default engine               | Node + Playwright remains the default until the compatibility matrix is fully green |

## 13. Decisions

| #   | Decision                                                       | Reason                                                                     | Revisit when                                                    |
| --- | -------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 1   | Native engine lives in the existing Go daemon behind env/flags | Reuses the tested relay, lifecycle and security checks                     | An engine needs a process boundary                              |
| 2   | Keep the TypeScript thin process and the extension             | The extension is the security boundary; the thin process is the MCP client | MCP over stdio is implemented in Go                             |
| 3   | No Playwright, no CDP bridge in native mode                    | The bridge exists only to make Playwright believe it is Chrome             | Never for this engine                                           |
| 4   | Speak CDP directly over the extension's `cdp` request          | One fewer hop, no emulated `Browser.*`/`Target.*`                          | A needed command is missing from `chrome.debugger`              |
| 5   | Public tab IDs in the daemon                                   | Chrome tab IDs collide across profiles                                     | Extensions expose stable global IDs                             |
| 6   | Locators in a whitelisted in-page evaluator                    | Playwright's locator engine is not a dependency                            | A locator needs cross-origin frame access                       |
| 7   | Opt-in until parity is complete                                | The Node engine remains the rollback path                                  | The compatibility matrix is fully green and benchmarks reviewed |
| 8   | Page content is data; the script never comes from the page     | Prompt injection must not become command injection                         | Never                                                           |

## 14. Further reading

| Document                                                               | Contents                                                         |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [architecture.md](architecture.md)                                     | The short architectural overview                                 |
| [security.md](security.md)                                             | Trust boundaries, refusals, downloads, uploads, prompt injection |
| [testing.md](testing.md)                                               | The browser suite and the real-browser checklist                 |
| [roadmap.md](roadmap.md)                                               | What exists, what is missing, and the order worth closing it in  |
| [architecture/ARCHITECTURE.md](architecture/ARCHITECTURE.md)           | Native Go engine: goals, layers, concurrency and decisions       |
| [architecture/COMPONENTS.md](architecture/COMPONENTS.md)               | Go packages, engine files and retained TypeScript components     |
| [architecture/PROTOCOL.md](architecture/PROTOCOL.md)                   | Every frame, the pairing bytes and the security invariants       |
| [migration/COMPATIBILITY_MATRIX.md](migration/COMPATIBILITY_MATRIX.md) | Node vs native behaviour, command by command                     |
| [migration/ROLLBACK.md](migration/ROLLBACK.md)                         | Returning to the Node engine                                     |
| [benchmarks/RESULTS.md](benchmarks/RESULTS.md)                         | Native engine measurements and how to reproduce them             |

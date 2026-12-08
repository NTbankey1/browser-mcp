# Repository Audit

## 1. Existing Packages & Apps

- `packages/protocol` (`@browsermcp/protocol`): Shared protocol definitions, frames, pairing, ports, close codes, and accepted extension IDs.
- `packages/mcp` (`@browsermcp/mcp`): The MCP server, thin client (`src/thin/`), daemon (`src/daemon/`), command engine (`src/commands/engine.ts`), CDP relay (`src/relay/`), and `browser` MCP tool (`src/tools/browser.ts`).
- `packages/extension-core` (`@browsermcp/extension-core`): Chromium extension background, content script, and popup logic.
- `apps/extension` (`@browsermcp/extension`): Self-built Chrome extension ("Browser MCP (self-built)").

## 2. Technology Stack & Tooling

- **Runtime**: Node.js `>=24.0.0` (includes built-in `node:sqlite` `DatabaseSync` and native TypeScript/ESM support).
- **Package Manager**: `pnpm@12.9.1` with `pnpm-workspace.yaml`.
- **Language**: TypeScript (`^7.0.2`), Zod (`^4.6.7`) for runtime schema validation.
- **Browser Automation**: `playwright-core` (`1.65.0`) + Chrome DevTools Protocol (CDP) via extension relay.
- **Testing & Quality**: `vitest` (`^5.1.0`), `oxlint` (`^1.92.0`), `oxfmt` (`^0.77.0`).

## 3. Reusable Components

- **Browser Control**: `@browsermcp/mcp` command engine (`src/commands/engine.ts`) and `browser` tool (`src/tools/browser.ts`) already provide tab discovery, navigation, semantic DOM snapshots, clicking, typing, and waiting.
- **Schema Validation**: `zod` v4 is already installed and used across `@browsermcp/mcp`.
- **SQLite**: Node 24's built-in `node:sqlite` (`DatabaseSync`) provides zero-dependency, WAL-mode SQLite persistence.

## 4. Missing Capabilities (To Be Built)

- Autonomous Orchestrator, Task Manager, and State Machine
- SQLite Persistence layer with migrations, checkpoints, and audit logs
- Browser Agent Adapters for `https://claude.ai/new` and `https://chatgpt.com/`
- Strongly typed Agent Communication Protocol
- Multi-round Debate Engine & Evidence-based Consensus Engine
- Autonomous Execution Engine (Planner, Tool Registry, Executor, Retry/Recovery)
- Security & Permission Engine (workspace isolation, allowlists, prompt injection guards)
- Verification Engine & Persistent Memory
- React/Tailwind Monitoring Dashboard

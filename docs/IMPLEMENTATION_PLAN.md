# Implementation Plan

## Phase 0 — Repository Audit (Completed)

- Audit existing packages, tools, and test baseline.
- Deliver `docs/REPOSITORY_AUDIT.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`.

## Phase 1 — Autonomous Foundation

- Scaffold `packages/autonomous` (`@browsermcp/autonomous`).
- Implement SQLite persistence (`node:sqlite` WAL mode, migrations, repositories).
- Implement State Machine, Task Manager, Event/Audit Logger, and Configuration validation.
- Write and run unit tests.

## Phase 2 — Browser Agents

- Implement `BrowserTransport` interface wrapping Browser MCP commands.
- Implement `BrowserSessionManager`, `ClaudeBrowserAgent`, `ChatGPTBrowserAgent`, and `ResponseExtractor`.
- Handle login/CAPTCHA detection (pause & notify), timeouts, and duplicate submission prevention.
- Write and run unit tests with mock/simulated browser transport.

## Phase 3 — Intelligence (Protocol, Debate & Consensus)

- Implement Zod-validated `AgentMessage` protocol.
- Implement `DebateEngine` (max 3 rounds, early termination, persistence).
- Implement `ConsensusEngine` & `EvidenceValidator`.
- Write and run unit tests for disagreement, malformed messages, and consensus.

## Phase 4 — Execution & Security

- Implement `PermissionEngine` (workspace isolation, command allowlist, approval gates, secret redaction).
- Implement `Planner`, `ToolRegistry`, `FilesystemAdapter`, `TerminalAdapter`, `GitAdapter`, `CheckpointManager`, and `Executor`.
- Write and run unit tests.

## Phase 5 — Verification, Recovery & Memory

- Implement `VerificationEngine`, `RecoveryManager`, and `MemoryStore`.
- Write and run unit tests.

## Phase 6 — Dashboard

- Scaffold `apps/dashboard` (React + Tailwind CSS) or lightweight HTTP-served UI.
- Implement all 11 required sections backed by real backend state.

## Phase 7 — End-to-End Hardening

- Run end-to-end acceptance workflow tests covering browser failure, AI disagreement, malformed responses, restart recovery, duplicate prevention, permission enforcement, and failed execution recovery.

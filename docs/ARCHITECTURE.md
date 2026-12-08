# Autonomous Multi-Agent Browser MCP Architecture

## Overview

We extend the existing Browser MCP monorepo with a modular monolith package `packages/autonomous` (`@browsermcp/autonomous`) and a lightweight React/Tailwind dashboard `apps/dashboard`. All existing packages (`@browsermcp/protocol`, `@browsermcp/mcp`, `@browsermcp/extension-core`, `@browsermcp/extension`) remain intact.

## Logical Components (`packages/autonomous`)

1. **Persistence (`src/db/`)**:
   - SQLite (`node:sqlite` `DatabaseSync` with WAL mode, foreign keys, and migrations).
   - Tables: `tasks`, `agent_messages`, `debate_rounds`, `proposals`, `consensus_decisions`, `execution_plans`, `execution_steps`, `tool_calls`, `checkpoints`, `verification_results`, `audit_logs`, `memories`.
2. **State Machine & Task Manager (`src/core/`)**:
   - Explicit states: `CREATED`, `ANALYZING`, `DEBATING`, `CONSENSUS`, `PLANNING`, `EXECUTING`, `VERIFYING`, `RECOVERING`, `WAITING_FOR_USER`, `COMPLETED`, `FAILED`, `CANCELLED`, `ROLLED_BACK`.
   - Validated state transitions, persisted to SQLite, supporting safe restart recovery.
3. **Browser Agents (`src/agents/`)**:
   - `BrowserSessionManager`: Reuses Browser MCP tabs/sessions, detects login expiration and CAPTCHA/verification screens (pauses and notifies user without bypassing).
   - `ClaudeBrowserAgent` (`https://claude.ai/new`) & `ChatGPTBrowserAgent` (`https://chatgpt.com/`): Semantic DOM discovery, submission verification, completion detection, duplicate prevention.
4. **Protocol, Debate & Consensus (`src/debate/`)**:
   - Strongly typed `AgentMessage` validated with Zod.
   - `DebateEngine`: Up to 3 rounds (Round 0 Independent Analysis -> Round 1 Cross Examination -> Round 2 Revision -> Round 3 Final Review).
   - `ConsensusEngine`: Weighted scoring (Correctness 25%, Evidence 20%, Feasibility 20%, Security 15%, Maintainability 10%, Performance 10%) with non-overridable security gates.
5. **Security & Permissions (`src/security/`)**:
   - `PermissionEngine`: Workspace path validation, terminal command allowlists, approval gates for destructive/external actions, secret redaction, untrusted-input isolation.
6. **Execution, Verification & Recovery (`src/execution/`)**:
   - `Planner`, `ToolRegistry` (Browser, Filesystem, Terminal, Git), `Executor` (idempotency keys, dependency order), `CheckpointManager`, `VerificationEngine`, `RecoveryManager` (max 3 retries, dual-agent error analysis).
7. **Orchestrator & HTTP API (`src/orchestrator/`)**:
   - Coordinates the end-to-end lifecycle and exposes a local HTTP/SSE API for the Dashboard.

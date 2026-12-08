# Autonomous Integration Plan

1. **Tool Registration**: Register `autonomous_run`, `autonomous_status`, and `autonomous_cancel` in `packages/mcp/src/tools/autonomous.ts` and expose them via `daemon.ts` `tools/list`.
2. **Transport Reuse**: Implement `DaemonBrowserTransport` in `packages/mcp/src/autonomous/runtime.ts` delegating to `engine.callTool(sessionId, "browser", { commands })`.
3. **Persistence & Lifecycle**: Store task state, debate rounds, consensus, execution steps, and audit logs in `<BROWSER_MCP_HOME>/autonomous.db` (SQLite WAL mode).
4. **Verification**: Run full `@browsermcp/mcp` and `@browsermcp/autonomous` test suites, typecheck, and build.

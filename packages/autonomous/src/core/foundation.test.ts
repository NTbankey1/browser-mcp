import { describe, it, expect } from "vitest";

import { loadConfig } from "../config.js";
import { openDatabase } from "../db/schema.js";
import { AuditLogger, redactSecrets } from "./audit-logger.js";
import { isValidTransition } from "./state-machine.js";
import { TaskManager } from "./task-manager.js";

describe("Phase 1: Autonomous Foundation", () => {
  it("validates config with defaults", () => {
    const cfg = loadConfig({ workspaceRoot: "/tmp/ws" });
    expect(cfg.claudeUrl).toBe("https://claude.ai/new");
    expect(cfg.chatgptUrl).toBe("https://chatgpt.com/");
    expect(cfg.maxDebateRounds).toBe(3);
  });

  it("enforces valid state transitions", () => {
    expect(isValidTransition("CREATED", "ANALYZING")).toBe(true);
    expect(isValidTransition("CREATED", "COMPLETED")).toBe(false);
    expect(isValidTransition("EXECUTING", "VERIFYING")).toBe(true);
    expect(isValidTransition("COMPLETED", "EXECUTING")).toBe(false);
  });

  it("redacts secrets in audit logs", () => {
    const redacted = redactSecrets(
      "token=secret123456 sk-abcdefghijklmnopqrstuvwx",
    );
    expect(redacted).not.toContain("secret123456");
    expect(redacted).not.toContain("sk-abcdefghijklmnopqrstuvwx");
  });

  it("persists tasks and transitions in SQLite", () => {
    const db = openDatabase(":memory:");
    const audit = new AuditLogger(db);
    const tm = new TaskManager(db, audit);

    const task = tm.createTask(
      "Test task",
      "Verify SQLite persistence",
      "/tmp/ws",
    );
    expect(task.state).toBe("CREATED");

    const updated = tm.transition(task.id, "ANALYZING");
    expect(updated.state).toBe("ANALYZING");
    expect(tm.listResumableTasks().length).toBe(1);

    expect(() => tm.transition(task.id, "COMPLETED")).toThrow(
      /Invalid task state transition/,
    );

    const logs = audit.listForTask(task.id);
    expect(logs.length).toBe(2);
    db.close();
  });
});

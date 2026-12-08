import { describe, it, expect } from "vitest";

import type {
  BaseBrowserAgent,
  AgentSendResult,
} from "../agents/base-agent.js";
import { AuditLogger } from "../core/audit-logger.js";
import { TaskManager } from "../core/task-manager.js";
import { openDatabase } from "../db/schema.js";
import { ConsensusEngine } from "./consensus-engine.js";
import { DebateEngine } from "./debate-engine.js";

class FakeAgent {
  constructor(
    public readonly name: "claude" | "chatgpt",
    private readonly responses: string[],
  ) {}
  private idx = 0;
  async sendPrompt(): Promise<AgentSendResult> {
    const resp =
      this.responses[Math.min(this.idx++, this.responses.length - 1)];
    return { ok: true, response: resp };
  }
}

describe("Phase 3: Protocol, Debate & Consensus", () => {
  it("runs debate rounds, handles malformed output, and reaches consensus", async () => {
    const db = openDatabase(":memory:");
    const audit = new AuditLogger(db);
    const tm = new TaskManager(db, audit);
    const task = tm.createTask(
      "Build feature",
      "Implement X safely",
      "/tmp/ws",
    );

    const claude = new FakeAgent("claude", [
      JSON.stringify({
        summary: "Use modular approach",
        approach: "Modular",
        steps: ["Step 1", "Step 2"],
        evidence: ["Existing pattern in repo"],
        risks: [],
        critiques: [],
        agreesWithOther: false,
        securityConcerns: [],
      }),
      "not json at all",
      JSON.stringify({
        summary: "Revised modular approach",
        approach: "Modular + validated",
        steps: ["Step 1", "Step 2"],
        evidence: ["Existing pattern in repo", "Test coverage"],
        risks: [],
        critiques: [],
        agreesWithOther: true,
        securityConcerns: [],
      }),
    ]) as unknown as BaseBrowserAgent;

    const chatgpt = new FakeAgent("chatgpt", [
      JSON.stringify({
        summary: "Add validation",
        approach: "Validated",
        steps: ["Step 1"],
        evidence: ["Zod schema"],
        risks: ["Input edge case"],
        critiques: ["Missing validation"],
        agreesWithOther: false,
        securityConcerns: [],
      }),
      JSON.stringify({
        summary: "Agreed on modular + validated",
        approach: "Modular + validated",
        steps: ["Step 1", "Step 2"],
        evidence: ["Zod schema", "Tests"],
        risks: [],
        critiques: [],
        agreesWithOther: true,
        securityConcerns: [],
      }),
    ]) as unknown as BaseBrowserAgent;

    const debateEngine = new DebateEngine(db, claude, chatgpt, 3);
    const debate = await debateEngine.runDebate(task.id, task.description);

    expect(debate.genuineAgreement).toBe(true);
    expect(debate.roundsCompleted).toBe(1);

    const consensus = new ConsensusEngine(db).decide(task.id, debate);
    expect(consensus.requiresUserApproval).toBe(false);
    expect(consensus.scores.claude.total).toBeGreaterThan(0.7);
    db.close();
  });
});

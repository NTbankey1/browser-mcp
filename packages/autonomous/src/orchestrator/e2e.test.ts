import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

import {
  openDatabase,
  loadConfig,
  AutonomousOrchestrator,
  type BaseBrowserAgent,
  type AgentSendResult,
} from "../index.js";

class SimAgent {
  constructor(
    public readonly name: "claude" | "chatgpt",
    private readonly agreesOnRound1: boolean,
  ) {}
  private call = 0;
  async sendPrompt(): Promise<AgentSendResult> {
    this.call++;
    return {
      ok: true,
      response: JSON.stringify({
        summary: `${this.name} analysis`,
        approach: "Create verified output.txt",
        steps: ["Write output.txt"],
        evidence: ["Workspace writeable"],
        risks: [],
        critiques: [],
        agreesWithOther: this.call > 1 && this.agreesOnRound1,
        securityConcerns: [],
      }),
    };
  }
}

describe("Phase 7: End-to-End Acceptance Workflow", () => {
  it("completes debate -> consensus -> plan -> execute -> verify -> persist", async () => {
    const ws = mkdtempSync(join(tmpdir(), "bmcp-e2e-"));
    const db = openDatabase(":memory:");
    const config = loadConfig({ workspaceRoot: ws, allowedCommands: ["node"] });

    const claude = new SimAgent("claude", true) as unknown as BaseBrowserAgent;
    const chatgpt = new SimAgent(
      "chatgpt",
      true,
    ) as unknown as BaseBrowserAgent;

    const orchestrator = new AutonomousOrchestrator(
      db,
      config,
      claude,
      chatgpt,
    );
    const report = await orchestrator.runTask(
      "Create output artifact",
      "Write output.txt and verify it",
      async () => orchestrator.tools.writeFile("output.txt", "autonomous-ok"),
      [{ checkType: "node-check", command: "node --version" }],
    );

    expect(report.task.state).toBe("COMPLETED");
    expect(report.verificationPassed).toBe(true);
    expect(readFileSync(join(ws, "output.txt"), "utf8")).toBe("autonomous-ok");
    db.close();
  });
});

import type { DatabaseSync } from "node:sqlite";

import type { BaseBrowserAgent } from "../agents/base-agent.js";
import type { AutonomousConfig } from "../config.js";
import { AuditLogger } from "../core/audit-logger.js";
import { MemoryStore } from "../core/memory-store.js";
import { TaskManager, type TaskRecord } from "../core/task-manager.js";
import {
  ConsensusEngine,
  type ConsensusDecision,
} from "../debate/consensus-engine.js";
import { DebateEngine } from "../debate/debate-engine.js";
import { Executor, type StepRunner } from "../execution/executor.js";
import { Planner } from "../execution/planner.js";
import { RecoveryManager } from "../execution/recovery.js";
import { ToolRegistry } from "../execution/tools.js";
import {
  VerificationEngine,
  type VerificationCheck,
} from "../execution/verification.js";
import { PermissionEngine } from "../security/permission-engine.js";

export interface OrchestratorReport {
  task: TaskRecord;
  decision?: ConsensusDecision;
  verificationPassed?: boolean;
  error?: string;
}

export class AutonomousOrchestrator {
  readonly audit: AuditLogger;
  readonly tasks: TaskManager;
  readonly memory: MemoryStore;
  readonly permissions: PermissionEngine;
  readonly tools: ToolRegistry;

  constructor(
    private readonly db: DatabaseSync,
    private readonly config: AutonomousConfig,
    private readonly claude: BaseBrowserAgent,
    private readonly chatgpt: BaseBrowserAgent,
  ) {
    this.audit = new AuditLogger(db);
    this.tasks = new TaskManager(db, this.audit);
    this.memory = new MemoryStore(db);
    this.permissions = new PermissionEngine(
      config.workspaceRoot,
      config.allowedCommands,
    );
    this.tools = new ToolRegistry(config.workspaceRoot, this.permissions);
  }

  async runTask(
    title: string,
    description: string,
    stepRunner: StepRunner,
    verificationChecks: VerificationCheck[] = [],
  ): Promise<OrchestratorReport> {
    let task = this.tasks.createTask(
      title,
      description,
      this.config.workspaceRoot,
    );

    try {
      task = this.tasks.transition(task.id, "ANALYZING");
      task = this.tasks.transition(task.id, "DEBATING");

      const debateEngine = new DebateEngine(
        this.db,
        this.claude,
        this.chatgpt,
        this.config.maxDebateRounds,
      );
      const debate = await debateEngine.runDebate(task.id, description);

      task = this.tasks.transition(task.id, "CONSENSUS");
      const decision = new ConsensusEngine(this.db).decide(task.id, debate);
      this.memory.save("consensus", task.id, decision.rationale, task.id);

      if (decision.requiresUserApproval) {
        task = this.tasks.transition(task.id, "WAITING_FOR_USER");
        return { task, decision };
      }

      task = this.tasks.transition(task.id, "PLANNING");
      const { planId, steps } = new Planner(this.db).createPlan(decision);

      task = this.tasks.transition(task.id, "EXECUTING");
      const executor = new Executor(this.db);
      const execResult = await executor.executePlan(
        task.id,
        planId,
        steps,
        stepRunner,
      );

      if (!execResult.ok) {
        task = this.tasks.transition(task.id, "RECOVERING", execResult.error);
        const recovery = new RecoveryManager(
          this.claude,
          this.chatgpt,
          this.config.maxRecoveryRounds,
        );
        await recovery.analyzeFailure(
          task.id,
          execResult.error ?? "Unknown execution error",
          1,
        );
        task = this.tasks.transition(task.id, "FAILED", execResult.error);
        return { task, decision, error: execResult.error };
      }

      task = this.tasks.transition(task.id, "VERIFYING");
      const verifier = new VerificationEngine(this.db, this.tools);
      const summary = verifier.verify(task.id, verificationChecks);

      if (!summary.passed) {
        task = this.tasks.transition(
          task.id,
          "FAILED",
          "Verification checks failed",
        );
        return {
          task,
          decision,
          verificationPassed: false,
          error: "Verification checks failed",
        };
      }

      task = this.tasks.transition(task.id, "COMPLETED");
      this.memory.save(
        "completed_task",
        task.id,
        `Completed ${title}`,
        task.id,
      );
      return { task, decision, verificationPassed: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      task = this.tasks.transition(task.id, "FAILED", msg);
      return { task, error: msg };
    }
  }
}

import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { PlannedStep } from "./planner.js";
import type { ToolResult } from "./tools.js";

export type StepRunner = (step: PlannedStep) => Promise<ToolResult>;

export class Executor {
  constructor(private readonly db: DatabaseSync) {}

  createCheckpoint(taskId: string, label: string, stepId?: string): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO checkpoints (id, task_id, step_id, label, git_ref, metadata_json, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      )
      .run(id, taskId, stepId ?? null, label, JSON.stringify({}), Date.now());
    return id;
  }

  async executePlan(
    taskId: string,
    planId: string,
    steps: PlannedStep[],
    runner: StepRunner,
  ): Promise<{ ok: boolean; failedStep?: PlannedStep; error?: string }> {
    this.createCheckpoint(taskId, `pre-plan-${planId}`);

    for (const step of steps) {
      const existing = this.db
        .prepare(`SELECT status FROM execution_steps WHERE idempotency_key = ?`)
        .get(step.idempotencyKey) as { status: string } | undefined;

      if (existing?.status === "COMPLETED") {
        continue;
      }

      const startedAt = Date.now();
      this.db
        .prepare(
          `UPDATE execution_steps SET status = 'RUNNING', started_at = ?, attempts = attempts + 1 WHERE step_id = ?`,
        )
        .run(startedAt, step.stepId);

      const res = await runner(step);
      const endedAt = Date.now();

      this.db
        .prepare(
          `INSERT INTO tool_calls (id, task_id, step_id, tool_name, input_json, output_json, status, error, started_at, ended_at)
           VALUES (?, ?, ?, 'step-runner', ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          taskId,
          step.stepId,
          JSON.stringify({ description: step.description }),
          JSON.stringify({ output: res.output }),
          res.ok ? "COMPLETED" : "FAILED",
          res.error ?? null,
          startedAt,
          endedAt,
        );

      if (!res.ok) {
        this.db
          .prepare(
            `UPDATE execution_steps SET status = 'FAILED', ended_at = ?, error = ? WHERE step_id = ?`,
          )
          .run(endedAt, res.error ?? "Step failed", step.stepId);
        return {
          ok: false,
          failedStep: step,
          error: res.error ?? "Step failed",
        };
      }

      this.db
        .prepare(
          `UPDATE execution_steps SET status = 'COMPLETED', ended_at = ?, output = ? WHERE step_id = ?`,
        )
        .run(endedAt, res.output, step.stepId);
    }

    this.db
      .prepare(`UPDATE execution_plans SET status = 'COMPLETED' WHERE id = ?`)
      .run(planId);
    return { ok: true };
  }
}

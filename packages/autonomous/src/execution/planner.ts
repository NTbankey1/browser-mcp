import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { ConsensusDecision } from "../debate/consensus-engine.js";

export interface PlannedStep {
  stepId: string;
  planId: string;
  taskId: string;
  description: string;
  dependencies: string[];
  permittedTools: string[];
  timeoutMs: number;
  retryLimit: number;
  verificationCriteria: string;
  idempotencyKey: string;
}

export class Planner {
  constructor(private readonly db: DatabaseSync) {}

  createPlan(decision: ConsensusDecision): {
    planId: string;
    steps: PlannedStep[];
  } {
    const planId = randomUUID();
    this.db
      .prepare(
        `INSERT INTO execution_plans (id, task_id, decision_id, status, created_at) VALUES (?, ?, ?, 'PENDING', ?)`,
      )
      .run(planId, decision.taskId, decision.id, Date.now());

    const rawSteps =
      decision.selectedProposal.steps.length > 0
        ? decision.selectedProposal.steps
        : [decision.selectedProposal.approach];

    const steps: PlannedStep[] = rawSteps.map((desc, idx) => {
      const stepId = randomUUID();
      const prevId = idx > 0 ? [] : [];
      const idempotencyKey = `${decision.taskId}:${planId}:step-${idx}`;
      this.db
        .prepare(
          `INSERT INTO execution_steps
           (step_id, plan_id, task_id, description, dependencies_json, inputs_json, expected_outputs_json, permitted_tools_json, timeout_ms, retry_limit, verification_criteria, status, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
        )
        .run(
          stepId,
          planId,
          decision.taskId,
          desc,
          JSON.stringify(prevId),
          JSON.stringify({}),
          JSON.stringify([]),
          JSON.stringify(["filesystem", "terminal", "git"]),
          60_000,
          3,
          "Command exit code 0 and expected output present",
          idempotencyKey,
        );

      return {
        stepId,
        planId,
        taskId: decision.taskId,
        description: desc,
        dependencies: prevId,
        permittedTools: ["filesystem", "terminal", "git"],
        timeoutMs: 60_000,
        retryLimit: 3,
        verificationCriteria: "Command exit code 0 and expected output present",
        idempotencyKey,
      };
    });

    return { planId, steps };
  }
}

import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { ToolRegistry } from "./tools.js";

export interface VerificationCheck {
  checkType: string;
  command: string;
}

export interface VerificationSummary {
  passed: boolean;
  results: Array<{
    checkType: string;
    passed: boolean;
    exitCode: number;
    output: string;
  }>;
}

export class VerificationEngine {
  constructor(
    private readonly db: DatabaseSync,
    private readonly tools: ToolRegistry,
  ) {}

  verify(
    taskId: string,
    checks: VerificationCheck[],
    stepId?: string,
  ): VerificationSummary {
    const results: Array<{
      checkType: string;
      passed: boolean;
      exitCode: number;
      output: string;
    }> = [];
    let allPassed = true;

    for (const check of checks) {
      const res = this.tools.runCommand(check.command);
      const passed = res.ok && (res.exitCode ?? 1) === 0;
      if (!passed) allPassed = false;

      this.db
        .prepare(
          `INSERT INTO verification_results (id, task_id, step_id, check_type, passed, exit_code, output, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          taskId,
          stepId ?? null,
          check.checkType,
          passed ? 1 : 0,
          res.exitCode ?? (passed ? 0 : 1),
          res.output || res.error || "",
          Date.now(),
        );

      results.push({
        checkType: check.checkType,
        passed,
        exitCode: res.exitCode ?? (passed ? 0 : 1),
        output: res.output || res.error || "",
      });
    }

    return { passed: allPassed, results };
  }
}

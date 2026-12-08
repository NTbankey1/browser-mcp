import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

const SECRET_PATTERNS = [
  /(?:api[_-]?key|token|secret|password|cookie|authorization)\s*[:=]\s*["']?[^\s"']+/gi,
  /sk-[a-zA-Z0-9]{20,}/g,
  /Bearer\s+[a-zA-Z0-9._-]+/gi,
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  return out;
}

export class AuditLogger {
  constructor(private readonly db: DatabaseSync) {}

  log(
    actor: string,
    action: string,
    details: Record<string, unknown>,
    taskId?: string,
  ): void {
    const safeJson = redactSecrets(JSON.stringify(details));
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, task_id, actor, action, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), taskId ?? null, actor, action, safeJson, Date.now());
  }

  listForTask(taskId: string): Array<{
    id: string;
    actor: string;
    action: string;
    details: Record<string, unknown>;
    createdAt: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT id, actor, action, details_json, created_at FROM audit_logs WHERE task_id = ? ORDER BY created_at ASC`,
      )
      .all(taskId) as Array<{
      id: string;
      actor: string;
      action: string;
      details_json: string;
      created_at: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      actor: r.actor,
      action: r.action,
      details: JSON.parse(r.details_json) as Record<string, unknown>,
      createdAt: r.created_at,
    }));
  }
}

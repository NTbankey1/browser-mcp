import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import { redactSecrets } from "./audit-logger.js";

export class MemoryStore {
  constructor(private readonly db: DatabaseSync) {}

  save(category: string, key: string, content: string, taskId?: string): void {
    this.db
      .prepare(
        `INSERT INTO memories (id, task_id, category, key, content, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        taskId ?? null,
        category,
        key,
        redactSecrets(content),
        Date.now(),
      );
  }

  listByCategory(
    category: string,
    limit = 20,
  ): Array<{ key: string; content: string; createdAt: number }> {
    const rows = this.db
      .prepare(
        `SELECT key, content, created_at FROM memories WHERE category = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(category, limit) as Array<{
      key: string;
      content: string;
      created_at: number;
    }>;
    return rows.map((r) => ({
      key: r.key,
      content: r.content,
      createdAt: r.created_at,
    }));
  }
}

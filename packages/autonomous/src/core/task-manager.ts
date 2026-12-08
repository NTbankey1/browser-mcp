import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { AuditLogger } from "./audit-logger.js";
import { assertValidTransition, type TaskState } from "./state-machine.js";

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  state: TaskState;
  workspaceRoot: string;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  error: string | null;
}

export class TaskManager {
  constructor(
    private readonly db: DatabaseSync,
    private readonly audit: AuditLogger,
  ) {}

  createTask(
    title: string,
    description: string,
    workspaceRoot: string,
  ): TaskRecord {
    const id = randomUUID();
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO tasks (id, title, description, state, workspace_root, created_at, updated_at)
         VALUES (?, ?, ?, 'CREATED', ?, ?, ?)`,
      )
      .run(id, title, description, workspaceRoot, now, now);
    this.audit.log(
      "task-manager",
      "task.created",
      { title, workspaceRoot },
      id,
    );
    return this.getTask(id)!;
  }

  getTask(id: string): TaskRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, title, description, state, workspace_root, created_at, updated_at, completed_at, error
         FROM tasks WHERE id = ?`,
      )
      .get(id) as
      | {
          id: string;
          title: string;
          description: string;
          state: TaskState;
          workspace_root: string;
          created_at: number;
          updated_at: number;
          completed_at: number | null;
          error: string | null;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      state: row.state,
      workspaceRoot: row.workspace_root,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at,
      error: row.error,
    };
  }

  listTasks(): TaskRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, description, state, workspace_root, created_at, updated_at, completed_at, error
         FROM tasks ORDER BY created_at DESC`,
      )
      .all() as Array<{
      id: string;
      title: string;
      description: string;
      state: TaskState;
      workspace_root: string;
      created_at: number;
      updated_at: number;
      completed_at: number | null;
      error: string | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      state: r.state,
      workspaceRoot: r.workspace_root,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      completedAt: r.completed_at,
      error: r.error,
    }));
  }

  transition(id: string, to: TaskState, error?: string): TaskRecord {
    const current = this.getTask(id);
    if (!current) throw new Error(`Task not found: ${id}`);
    assertValidTransition(current.state, to);
    const now = Date.now();
    const completedAt =
      to === "COMPLETED" ||
      to === "FAILED" ||
      to === "CANCELLED" ||
      to === "ROLLED_BACK"
        ? now
        : null;
    this.db
      .prepare(
        `UPDATE tasks SET state = ?, updated_at = ?, completed_at = COALESCE(?, completed_at), error = COALESCE(?, error)
         WHERE id = ?`,
      )
      .run(to, now, completedAt, error ?? null, id);
    this.audit.log(
      "state-machine",
      "task.transition",
      { from: current.state, to, error },
      id,
    );
    return this.getTask(id)!;
  }

  listResumableTasks(): TaskRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM tasks WHERE state IN ('ANALYZING', 'DEBATING', 'CONSENSUS', 'PLANNING', 'EXECUTING', 'VERIFYING', 'RECOVERING')`,
      )
      .all() as Array<{ id: string }>;
    return rows.map((r) => this.getTask(r.id)!);
  }
}

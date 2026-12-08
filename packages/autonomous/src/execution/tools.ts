import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

import type { PermissionEngine } from "../security/permission-engine.js";

export interface ToolResult {
  ok: boolean;
  output: string;
  exitCode?: number;
  error?: string;
}

export class ToolRegistry {
  constructor(
    private readonly workspaceRoot: string,
    private readonly permissions: PermissionEngine,
  ) {}

  readFile(relPath: string): ToolResult {
    const perm = this.permissions.validatePath(relPath);
    if (!perm.allowed) return { ok: false, output: "", error: perm.reason };
    const abs = resolve(this.workspaceRoot, relPath);
    return { ok: true, output: readFileSync(abs, "utf8") };
  }

  writeFile(relPath: string, content: string): ToolResult {
    const perm = this.permissions.validatePath(relPath);
    if (!perm.allowed) return { ok: false, output: "", error: perm.reason };
    const abs = resolve(this.workspaceRoot, relPath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, "utf8");
    return { ok: true, output: `Wrote ${relPath}` };
  }

  runCommand(command: string, timeoutMs = 30_000): ToolResult {
    const perm = this.permissions.validateCommand(command);
    if (!perm.allowed) return { ok: false, output: "", error: perm.reason };
    const [bin, ...args] = command.trim().split(/\s+/);
    try {
      const out = execFileSync(bin, args, {
        cwd: this.workspaceRoot,
        timeout: timeoutMs,
        encoding: "utf8",
      });
      return { ok: true, output: out, exitCode: 0 };
    } catch (err: unknown) {
      const e = err as {
        status?: number;
        stdout?: string;
        stderr?: string;
        message?: string;
      };
      return {
        ok: false,
        output: `${e.stdout ?? ""}\n${e.stderr ?? ""}`.trim(),
        exitCode: e.status ?? 1,
        error: e.message ?? "Command failed",
      };
    }
  }
}

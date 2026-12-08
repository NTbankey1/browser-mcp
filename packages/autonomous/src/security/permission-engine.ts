import { resolve, relative } from "node:path";

export interface PermissionDecision {
  allowed: boolean;
  requiresApproval: boolean;
  reason?: string;
}

export class PermissionEngine {
  constructor(
    private readonly workspaceRoot: string,
    private readonly allowedCommands: string[],
  ) {}

  validatePath(targetPath: string): PermissionDecision {
    const absWorkspace = resolve(this.workspaceRoot);
    const absTarget = resolve(absWorkspace, targetPath);
    const rel = relative(absWorkspace, absTarget);
    if (rel.startsWith("..") || resolve(rel) === rel) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Path "${targetPath}" is outside configured workspace "${absWorkspace}"`,
      };
    }
    return { allowed: true, requiresApproval: false };
  }

  validateCommand(command: string): PermissionDecision {
    const trimmed = command.trim();
    if (!trimmed) {
      return {
        allowed: false,
        requiresApproval: false,
        reason: "Empty command",
      };
    }
    if (/[;&|`$()]/.test(trimmed)) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Shell metacharacters are not permitted in "${trimmed}"`,
      };
    }
    const bin = trimmed.split(/\s+/)[0];
    if (!this.allowedCommands.includes(bin)) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Command "${bin}" is not in the allowlist`,
      };
    }
    if (
      bin === "git" &&
      /\b(push|reset\s+--hard|clean\s+-fd)\b/.test(trimmed)
    ) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: `Destructive or remote git operation requires user approval: "${trimmed}"`,
      };
    }
    return { allowed: true, requiresApproval: false };
  }
}

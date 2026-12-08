import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

import { PermissionEngine } from "../security/permission-engine.js";
import { ToolRegistry } from "./tools.js";

describe("Phase 4: Execution & Permissions", () => {
  it("blocks paths outside workspace and disallowed commands", () => {
    const ws = mkdtempSync(join(tmpdir(), "bmcp-exec-"));
    const perms = new PermissionEngine(ws, ["node", "git"]);
    const tools = new ToolRegistry(ws, perms);

    expect(tools.readFile("../../etc/passwd").ok).toBe(false);
    expect(tools.runCommand("rm -rf /").ok).toBe(false);
    expect(tools.runCommand("git push origin main").ok).toBe(false);
    expect(tools.runCommand("node -e '1+1'; rm -rf /").ok).toBe(false);

    const writeRes = tools.writeFile("hello.txt", "world");
    expect(writeRes.ok).toBe(true);
    expect(tools.readFile("hello.txt").output).toBe("world");
  });
});

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

import { AutonomousRuntime } from "./runtime.js";

describe("AutonomousRuntime MCP integration", () => {
  it("validates autonomous_run input and handles status & cancel", async () => {
    const home = mkdtempSync(join(tmpdir(), "bmcp-rt-"));
    const runtime = new AutonomousRuntime(home);

    const badRun = await runtime.handleRun({}, async () => ({ content: [] }));
    expect(badRun.isError).toBe(true);

    const status = runtime.handleStatus({});
    expect(status.isError).toBeUndefined();

    const cancel = runtime.handleCancel({ task_id: "non-existent" });
    expect(cancel.isError).toBeUndefined();
    expect(
      JSON.parse((cancel.content[0] as { text: string }).text).cancelled,
    ).toBe(false);
  });
});

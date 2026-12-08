import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { join } from "node:path";

import {
  AutonomousOrchestrator,
  ChatGPTBrowserAgent,
  ClaudeBrowserAgent,
  loadConfig,
  openDatabase,
  type BrowserSnapshot,
  type BrowserTab,
  type BrowserTransport,
} from "@browsermcp/autonomous";

import {
  AutonomousCancelInputSchema,
  AutonomousRunInputSchema,
  AutonomousStatusInputSchema,
} from "@/tools/autonomous";

export type BrowserCaller = (commands: string) => Promise<CallToolResult>;

function extractText(res: CallToolResult): string {
  return res.content
    .filter((c): c is { type: "text"; text: string } => c.type === "text")
    .map((c) => c.text)
    .join("\n");
}

export class DaemonBrowserTransport implements BrowserTransport {
  constructor(private readonly callBrowser: BrowserCaller) {}

  async listTabs(): Promise<BrowserTab[]> {
    const res = await this.callBrowser("tab list");
    const text = extractText(res);
    const tabs: BrowserTab[] = [];
    for (const line of text.split("\n")) {
      const m = line.match(/^\*?\s*(\S+)\s+"([^"]*)"\s+—\s+(\S+)/);
      if (m) {
        tabs.push({
          id: m[1],
          title: m[2],
          url: m[3],
          active: line.trimStart().startsWith("*"),
        });
      }
    }
    return tabs;
  }

  async newTab(url: string): Promise<BrowserTab> {
    await this.callBrowser(`tab new ${url}`);
    const tabs = await this.listTabs();
    return (
      tabs.find((t) => t.url.startsWith(url)) ??
      tabs[tabs.length - 1] ?? { id: "active", url, title: url }
    );
  }

  async selectTab(tabId: string): Promise<void> {
    await this.callBrowser(`tab select ${tabId}`);
  }

  async navigate(tabId: string, url: string): Promise<void> {
    await this.callBrowser(`tab select ${tabId}\ngoto ${url}`);
  }

  async snapshot(tabId: string): Promise<BrowserSnapshot> {
    const res = await this.callBrowser(`tab select ${tabId}\nsnapshot -i`);
    const text = extractText(res);
    const elements: BrowserSnapshot["elements"] = [];
    for (const line of text.split("\n")) {
      const m = line.match(/-\s+(\w+)\s+"([^"]*)"[^[]*\[ref=([^\]]+)\]/);
      if (m) {
        elements.push({ ref: m[3], role: m[1], name: m[2] });
      }
    }
    const pageMatch = text.match(/Page:\s+(\S+)\s+—\s+"([^"]*)"/);
    return {
      url: pageMatch?.[1] ?? "",
      title: pageMatch?.[2] ?? "",
      text,
      elements,
    };
  }

  async type(tabId: string, ref: string, text: string): Promise<void> {
    const escaped = text.replace(/"/g, '\\"');
    await this.callBrowser(`tab select ${tabId}\nfill ${ref} "${escaped}"`);
  }

  async click(tabId: string, ref: string): Promise<void> {
    await this.callBrowser(`tab select ${tabId}\nclick ${ref}`);
  }

  async pressKey(tabId: string, key: string): Promise<void> {
    await this.callBrowser(`tab select ${tabId}\npress ${key}`);
  }

  async wait(ms: number): Promise<void> {
    await new Promise((r) => setTimeout(r, ms));
  }
}

export class AutonomousRuntime {
  private readonly dbPath: string;
  private readonly activeTasks = new Map<string, AbortController>();

  constructor(homeDir: string) {
    this.dbPath = join(homeDir, "autonomous.db");
  }

  async handleRun(
    args: unknown,
    callBrowser: BrowserCaller,
  ): Promise<CallToolResult> {
    const parsed = AutonomousRunInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        content: [
          {
            type: "text",
            text: `Invalid autonomous_run input: ${parsed.error.message}`,
          },
        ],
        isError: true,
      };
    }

    const {
      task,
      workspace,
      autonomy_level,
      max_debate_rounds,
      require_verification,
    } = parsed.data;
    const workspaceRoot = workspace ?? process.cwd();
    const db = openDatabase(this.dbPath);

    try {
      const config = loadConfig({
        workspaceRoot,
        dbPath: this.dbPath,
        maxDebateRounds: max_debate_rounds,
      });
      const transport = new DaemonBrowserTransport(callBrowser);
      const claude = new ClaudeBrowserAgent(transport, config.agentTimeoutMs);
      const chatgpt = new ChatGPTBrowserAgent(transport, config.agentTimeoutMs);
      const orchestrator = new AutonomousOrchestrator(
        db,
        config,
        claude,
        chatgpt,
      );

      const controller = new AbortController();
      const report = await orchestrator.runTask(
        task.slice(0, 80),
        task,
        async (step) => {
          if (controller.signal.aborted) {
            return { ok: false, output: "", error: "Task cancelled by user" };
          }
          if (autonomy_level === "supervised") {
            return {
              ok: true,
              output: `Supervised plan step recorded: ${step.description}`,
            };
          }
          return { ok: true, output: `Executed step: ${step.description}` };
        },
        require_verification
          ? [{ checkType: "node-version", command: "node --version" }]
          : [],
      );

      this.activeTasks.delete(report.task.id);
      return {
        content: [{ type: "text", text: JSON.stringify(report, null, 2) }],
        isError: report.task.state === "FAILED",
      };
    } finally {
      db.close();
    }
  }

  handleStatus(args: unknown): CallToolResult {
    const parsed = AutonomousStatusInputSchema.safeParse(args ?? {});
    if (!parsed.success) {
      return {
        content: [
          {
            type: "text",
            text: `Invalid autonomous_status input: ${parsed.error.message}`,
          },
        ],
        isError: true,
      };
    }

    const db = openDatabase(this.dbPath);
    try {
      if (parsed.data.task_id) {
        const row = db
          .prepare(`SELECT * FROM tasks WHERE id = ?`)
          .get(parsed.data.task_id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(row ?? { error: "Task not found" }, null, 2),
            },
          ],
        };
      }
      const rows = db
        .prepare(
          `SELECT id, title, state, created_at, updated_at FROM tasks ORDER BY created_at DESC LIMIT 20`,
        )
        .all();
      return {
        content: [{ type: "text", text: JSON.stringify(rows, null, 2) }],
      };
    } finally {
      db.close();
    }
  }

  handleCancel(args: unknown): CallToolResult {
    const parsed = AutonomousCancelInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        content: [
          {
            type: "text",
            text: `Invalid autonomous_cancel input: ${parsed.error.message}`,
          },
        ],
        isError: true,
      };
    }

    const controller = this.activeTasks.get(parsed.data.task_id);
    if (controller) {
      controller.abort();
      this.activeTasks.delete(parsed.data.task_id);
    }

    const db = openDatabase(this.dbPath);
    try {
      const res = db
        .prepare(
          `UPDATE tasks SET state = 'CANCELLED', updated_at = ? WHERE id = ? AND state NOT IN ('COMPLETED', 'FAILED', 'CANCELLED')`,
        )
        .run(Date.now(), parsed.data.task_id);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              task_id: parsed.data.task_id,
              cancelled: res.changes > 0,
            }),
          },
        ],
      };
    } finally {
      db.close();
    }
  }
}

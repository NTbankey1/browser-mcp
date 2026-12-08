import { createHash } from "node:crypto";

import type { BrowserSnapshot, BrowserTransport } from "./browser-transport.js";
import { BrowserSessionManager } from "./session-manager.js";

export interface AgentPromptResult {
  ok: true;
  response: string;
}

export interface AgentPromptBlocked {
  ok: false;
  reason:
    | "LOGIN_REQUIRED"
    | "CAPTCHA_REQUIRED"
    | "DISCONNECTED"
    | "TIMEOUT"
    | "SUBMISSION_FAILED";
  message: string;
}

export type AgentSendResult = AgentPromptResult | AgentPromptBlocked;

export abstract class BaseBrowserAgent {
  abstract readonly name: "claude" | "chatgpt";
  abstract readonly url: string;
  abstract readonly urlPrefix: string;

  private readonly sentHashes = new Set<string>();
  protected readonly sessions: BrowserSessionManager;

  constructor(
    protected readonly transport: BrowserTransport,
    private readonly timeoutMs = 120_000,
    private readonly pollIntervalMs = 500,
  ) {
    this.sessions = new BrowserSessionManager(transport);
  }

  protected findInputRef(snapshot: BrowserSnapshot): string | null {
    const el = snapshot.elements.find(
      (e) => (e.role === "textbox" || e.role === "textarea") && !e.disabled,
    );
    return el?.ref ?? null;
  }

  protected findSendButtonRef(snapshot: BrowserSnapshot): string | null {
    const el = snapshot.elements.find(
      (e) =>
        e.role === "button" &&
        !e.disabled &&
        /send|submit|ask|message/i.test(e.name ?? ""),
    );
    return el?.ref ?? null;
  }

  protected isGenerating(snapshot: BrowserSnapshot): boolean {
    return snapshot.elements.some(
      (e) => e.role === "button" && /stop/i.test(e.name ?? ""),
    );
  }

  protected abstract extractLatestResponse(
    snapshot: BrowserSnapshot,
    prompt: string,
  ): string;

  async sendPrompt(
    prompt: string,
    correlationId: string,
  ): Promise<AgentSendResult> {
    const dedupKey = createHash("sha256")
      .update(`${this.name}:${correlationId}:${prompt}`)
      .digest("hex");
    if (this.sentHashes.has(dedupKey)) {
      return {
        ok: false,
        reason: "SUBMISSION_FAILED",
        message: `Duplicate submission prevented for correlationId=${correlationId}`,
      };
    }

    const session = await this.sessions.ensureSession(this.url, this.urlPrefix);
    if (!session.ok) {
      return { ok: false, reason: session.reason, message: session.message };
    }

    const { tab, snapshot } = session;
    const inputRef = this.findInputRef(snapshot);
    if (!inputRef) {
      return {
        ok: false,
        reason: "SUBMISSION_FAILED",
        message: `Could not locate prompt input on ${this.url}`,
      };
    }

    const beforeText = snapshot.text;
    await this.transport.type(tab.id, inputRef, prompt);
    const sendBtn = this.findSendButtonRef(snapshot);
    if (sendBtn) {
      await this.transport.click(tab.id, sendBtn);
    } else {
      await this.transport.pressKey(tab.id, "Enter");
    }

    this.sentHashes.add(dedupKey);

    const deadline = Date.now() + this.timeoutMs;
    let lastText = beforeText;
    let stableCount = 0;

    while (Date.now() < deadline) {
      await this.transport.wait(this.pollIntervalMs);
      const current = await this.transport.snapshot(tab.id);
      const generating = this.isGenerating(current);

      if (!generating && current.text !== beforeText) {
        if (current.text === lastText) {
          stableCount++;
        } else {
          stableCount = 0;
        }
        lastText = current.text;
        if (stableCount >= 1) {
          const extracted = this.extractLatestResponse(current, prompt);
          if (extracted.trim().length > 0) {
            return { ok: true, response: extracted.trim() };
          }
        }
      }
    }

    return {
      ok: false,
      reason: "TIMEOUT",
      message: `${this.name} did not finish responding within ${this.timeoutMs}ms`,
    };
  }
}

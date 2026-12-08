import { describe, it, expect } from "vitest";

import type {
  BrowserSnapshot,
  BrowserTab,
  BrowserTransport,
} from "./browser-transport.js";
import { ChatGPTBrowserAgent } from "./chatgpt-agent.js";
import { ClaudeBrowserAgent } from "./claude-agent.js";

class MockBrowserTransport implements BrowserTransport {
  tabs: BrowserTab[] = [];
  snapshots = new Map<string, BrowserSnapshot>();
  private counter = 0;

  async listTabs(): Promise<BrowserTab[]> {
    return this.tabs;
  }
  async newTab(url: string): Promise<BrowserTab> {
    const tab: BrowserTab = { id: `tab-${++this.counter}`, url, title: url };
    this.tabs.push(tab);
    this.snapshots.set(tab.id, {
      url,
      title: url,
      text: "",
      elements: [
        { ref: "input-1", role: "textbox", name: "Prompt" },
        { ref: "btn-1", role: "button", name: "Send" },
      ],
    });
    return tab;
  }
  async selectTab(): Promise<void> {}
  async navigate(tabId: string, url: string): Promise<void> {
    const t = this.tabs.find((x) => x.id === tabId);
    if (t) t.url = url;
  }
  async snapshot(tabId: string): Promise<BrowserSnapshot> {
    return this.snapshots.get(tabId)!;
  }
  async type(tabId: string, _ref: string, text: string): Promise<void> {
    const snap = this.snapshots.get(tabId)!;
    snap.text = `${snap.text}\n${text}\n{"decision":"ok","summary":"Analyzed"}`;
  }
  async click(): Promise<void> {}
  async pressKey(): Promise<void> {}
  async wait(): Promise<void> {}
}

describe("Phase 2: Browser Agents", () => {
  it("opens Claude & ChatGPT tabs, sends prompts, and extracts responses", async () => {
    const transport = new MockBrowserTransport();
    const claude = new ClaudeBrowserAgent(transport, 5000, 1);
    const chatgpt = new ChatGPTBrowserAgent(transport, 5000, 1);

    const res1 = await claude.sendPrompt("Analyze task X", "corr-1");
    expect(res1.ok).toBe(true);
    if (res1.ok) expect(res1.response).toContain("Analyzed");

    const res2 = await chatgpt.sendPrompt("Analyze task X", "corr-2");
    expect(res2.ok).toBe(true);
    expect(transport.tabs.length).toBe(2);
  });

  it("prevents duplicate submissions for the same correlationId and prompt", async () => {
    const transport = new MockBrowserTransport();
    const claude = new ClaudeBrowserAgent(transport, 5000, 1);
    await claude.sendPrompt("Same prompt", "corr-dup");
    const dup = await claude.sendPrompt("Same prompt", "corr-dup");
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.reason).toBe("SUBMISSION_FAILED");
  });

  it("detects CAPTCHA and pauses without bypassing", async () => {
    const transport = new MockBrowserTransport();
    const tab = await transport.newTab("https://claude.ai/new");
    transport.snapshots.set(tab.id, {
      url: "https://claude.ai/new",
      title: "Just a moment...",
      text: "Verify you are human - Cloudflare Turnstile",
      elements: [],
    });
    const claude = new ClaudeBrowserAgent(transport, 5000, 1);
    const res = await claude.sendPrompt("Hello", "corr-cap");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("CAPTCHA_REQUIRED");
  });
});

import { BaseBrowserAgent } from "./base-agent.js";
import type { BrowserSnapshot } from "./browser-transport.js";

export class ClaudeBrowserAgent extends BaseBrowserAgent {
  readonly name = "claude" as const;
  readonly url = "https://claude.ai/new";
  readonly urlPrefix = "https://claude.ai";

  protected extractLatestResponse(
    snapshot: BrowserSnapshot,
    prompt: string,
  ): string {
    const idx = snapshot.text.lastIndexOf(prompt);
    if (idx !== -1) {
      return snapshot.text.slice(idx + prompt.length).trim();
    }
    return snapshot.text.trim();
  }
}

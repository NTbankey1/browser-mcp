import { BaseBrowserAgent } from "./base-agent.js";
import type { BrowserSnapshot } from "./browser-transport.js";

export class ChatGPTBrowserAgent extends BaseBrowserAgent {
  readonly name = "chatgpt" as const;
  readonly url = "https://chatgpt.com/";
  readonly urlPrefix = "https://chatgpt.com";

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

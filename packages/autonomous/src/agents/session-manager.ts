import type {
  BrowserSnapshot,
  BrowserTab,
  BrowserTransport,
} from "./browser-transport.js";

export type SessionCheckResult =
  | { ok: true; tab: BrowserTab; snapshot: BrowserSnapshot }
  | {
      ok: false;
      reason: "LOGIN_REQUIRED" | "CAPTCHA_REQUIRED" | "DISCONNECTED";
      message: string;
    };

const CAPTCHA_PATTERNS = [
  /verify you are human/i,
  /cloudflare/i,
  /turnstile/i,
  /captcha/i,
  /are you a robot/i,
];

const LOGIN_PATTERNS = [
  /sign in to/i,
  /log in/i,
  /continue with google/i,
  /create an account/i,
];

export class BrowserSessionManager {
  constructor(private readonly transport: BrowserTransport) {}

  async ensureSession(
    targetUrl: string,
    urlMatchPrefix: string,
  ): Promise<SessionCheckResult> {
    try {
      const tabs = await this.transport.listTabs();
      let tab = tabs.find((t) => t.url.startsWith(urlMatchPrefix));
      if (!tab) {
        tab = await this.transport.newTab(targetUrl);
      } else {
        await this.transport.selectTab(tab.id);
      }

      const snapshot = await this.transport.snapshot(tab.id);
      const combined = `${snapshot.title}\n${snapshot.text}`;

      if (CAPTCHA_PATTERNS.some((p) => p.test(combined))) {
        return {
          ok: false,
          reason: "CAPTCHA_REQUIRED",
          message: `Human verification / CAPTCHA detected on ${snapshot.url}. Please complete verification in the browser.`,
        };
      }

      const hasPromptInput = snapshot.elements.some(
        (el) => el.role === "textbox" || el.role === "textarea",
      );
      if (!hasPromptInput && LOGIN_PATTERNS.some((p) => p.test(combined))) {
        return {
          ok: false,
          reason: "LOGIN_REQUIRED",
          message: `Authentication required on ${snapshot.url}. Please log in via the browser.`,
        };
      }

      return { ok: true, tab, snapshot };
    } catch (err) {
      return {
        ok: false,
        reason: "DISCONNECTED",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

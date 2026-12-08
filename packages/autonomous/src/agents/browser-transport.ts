export interface BrowserTab {
  id: string;
  url: string;
  title: string;
  active?: boolean;
}

export interface BrowserSnapshot {
  url: string;
  title: string;
  text: string;
  elements: Array<{
    ref: string;
    role: string;
    name?: string;
    placeholder?: string;
    disabled?: boolean;
  }>;
}

export interface BrowserTransport {
  listTabs(): Promise<BrowserTab[]>;
  newTab(url: string): Promise<BrowserTab>;
  selectTab(tabId: string): Promise<void>;
  navigate(tabId: string, url: string): Promise<void>;
  snapshot(tabId: string): Promise<BrowserSnapshot>;
  type(tabId: string, ref: string, text: string): Promise<void>;
  click(tabId: string, ref: string): Promise<void>;
  pressKey(tabId: string, key: string): Promise<void>;
  wait(ms: number): Promise<void>;
}

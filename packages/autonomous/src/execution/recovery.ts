import type { BaseBrowserAgent } from "../agents/base-agent.js";

export interface RecoveryPlan {
  recovered: boolean;
  analysis: string;
  review: string;
}

export class RecoveryManager {
  constructor(
    private readonly claude: BaseBrowserAgent,
    private readonly chatgpt: BaseBrowserAgent,
    private readonly maxRounds = 3,
  ) {}

  async analyzeFailure(
    taskId: string,
    error: string,
    round = 1,
  ): Promise<RecoveryPlan> {
    if (round > this.maxRounds) {
      return {
        recovered: false,
        analysis: "Max recovery rounds exceeded",
        review: "",
      };
    }

    const claudeRes = await this.claude.sendPrompt(
      `Execution failed with error:\n${error}\nAnalyze the root cause and propose a minimal fix.`,
      `${taskId}-rec-claude-${round}`,
    );
    if (!claudeRes.ok) {
      return { recovered: false, analysis: claudeRes.message, review: "" };
    }

    const chatgptRes = await this.chatgpt.sendPrompt(
      `Review Claude's recovery fix for error:\n${error}\nClaude proposed:\n${claudeRes.response}`,
      `${taskId}-rec-chatgpt-${round}`,
    );
    if (!chatgptRes.ok) {
      return {
        recovered: false,
        analysis: claudeRes.response,
        review: chatgptRes.message,
      };
    }

    return {
      recovered: true,
      analysis: claudeRes.response,
      review: chatgptRes.response,
    };
  }
}

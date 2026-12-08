import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { BaseBrowserAgent } from "../agents/base-agent.js";
import {
  AgentMessageSchema,
  extractStructuredPayload,
  type AgentMessage,
  type AgentProposalPayload,
  type MessageType,
} from "./protocol.js";

export interface DebateResult {
  roundsCompleted: number;
  claudeProposal: AgentProposalPayload;
  chatgptProposal: AgentProposalPayload;
  genuineAgreement: boolean;
  unresolvedDisagreements: string[];
}

export class DebateEngine {
  constructor(
    private readonly db: DatabaseSync,
    private readonly claude: BaseBrowserAgent,
    private readonly chatgpt: BaseBrowserAgent,
    private readonly maxRounds = 3,
  ) {}

  private persistMessage(msg: AgentMessage, rawResponse?: string): void {
    AgentMessageSchema.parse(msg);
    this.db
      .prepare(
        `INSERT INTO agent_messages (message_id, task_id, round, sender, receiver, message_type, timestamp, payload, correlation_id, raw_response)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        msg.message_id,
        msg.task_id,
        msg.round,
        msg.sender,
        msg.receiver,
        msg.message_type,
        msg.timestamp,
        JSON.stringify(msg.payload),
        msg.correlation_id,
        rawResponse ?? null,
      );
  }

  private persistProposal(
    taskId: string,
    round: number,
    agent: "claude" | "chatgpt",
    proposal: AgentProposalPayload,
  ): void {
    this.db
      .prepare(
        `INSERT INTO proposals (id, task_id, round, agent, content, evidence, risks, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        taskId,
        round,
        agent,
        JSON.stringify(proposal),
        JSON.stringify(proposal.evidence),
        JSON.stringify(proposal.risks),
        Date.now(),
      );
  }

  private async askAgent(
    agent: BaseBrowserAgent,
    taskId: string,
    round: number,
    messageType: MessageType,
    prompt: string,
  ): Promise<AgentProposalPayload> {
    const correlationId = `${taskId}-r${round}-${agent.name}-${randomUUID().slice(0, 8)}`;
    const result = await agent.sendPrompt(prompt, correlationId);
    if (!result.ok) {
      throw new Error(
        `${agent.name} blocked (${result.reason}): ${result.message}`,
      );
    }

    let parsed = extractStructuredPayload(result.response);
    if (!parsed.ok) {
      // Retry once asking for valid JSON
      const retry = await agent.sendPrompt(
        `Your previous response was malformed (${parsed.error}). Respond ONLY with valid JSON matching {summary, approach, steps, evidence, risks, critiques, agreesWithOther, securityConcerns}.`,
        `${correlationId}-retry`,
      );
      if (!retry.ok) {
        throw new Error(`${agent.name} retry blocked: ${retry.message}`);
      }
      parsed = extractStructuredPayload(retry.response);
      if (!parsed.ok) {
        throw new Error(
          `${agent.name} returned malformed structured output: ${parsed.error}`,
        );
      }
    }

    this.persistMessage(
      {
        message_id: randomUUID(),
        task_id: taskId,
        round,
        sender: agent.name,
        receiver: "orchestrator",
        message_type: messageType,
        timestamp: Date.now(),
        payload: parsed.data as unknown as Record<string, unknown>,
        correlation_id: correlationId,
      },
      result.response,
    );
    this.persistProposal(taskId, round, agent.name, parsed.data);
    return parsed.data;
  }

  async runDebate(
    taskId: string,
    taskDescription: string,
  ): Promise<DebateResult> {
    // Round 0: Independent Analysis
    const basePrompt = `Analyze this task independently and respond in JSON {summary, approach, steps, evidence, risks, critiques, agreesWithOther, securityConcerns}:\n${taskDescription}`;
    let [claudeProp, chatgptProp] = await Promise.all([
      this.askAgent(this.claude, taskId, 0, "independent_analysis", basePrompt),
      this.askAgent(
        this.chatgpt,
        taskId,
        0,
        "independent_analysis",
        basePrompt,
      ),
    ]);

    this.db
      .prepare(
        `INSERT INTO debate_rounds (id, task_id, round, status, summary, created_at) VALUES (?, ?, 0, 'COMPLETED', ?, ?)`,
      )
      .run(randomUUID(), taskId, "Independent analysis completed", Date.now());

    let roundsCompleted = 0;

    for (let round = 1; round <= this.maxRounds; round++) {
      roundsCompleted = round;
      const claudePrompt = `Round ${round}. Review ChatGPT's proposal and respond in JSON:\n${JSON.stringify(chatgptProp)}`;
      const chatgptPrompt = `Round ${round}. Review Claude's proposal and respond in JSON:\n${JSON.stringify(claudeProp)}`;

      const msgType: MessageType = round === 1 ? "critique" : "revision";
      [claudeProp, chatgptProp] = await Promise.all([
        this.askAgent(this.claude, taskId, round, msgType, claudePrompt),
        this.askAgent(this.chatgpt, taskId, round, msgType, chatgptPrompt),
      ]);

      const agreed = claudeProp.agreesWithOther && chatgptProp.agreesWithOther;
      this.db
        .prepare(
          `INSERT INTO debate_rounds (id, task_id, round, status, summary, created_at) VALUES (?, ?, ?, 'COMPLETED', ?, ?)`,
        )
        .run(
          randomUUID(),
          taskId,
          round,
          agreed ? "Genuine agreement reached" : "Debate round completed",
          Date.now(),
        );

      if (agreed) {
        return {
          roundsCompleted,
          claudeProposal: claudeProp,
          chatgptProposal: chatgptProp,
          genuineAgreement: true,
          unresolvedDisagreements: [],
        };
      }
    }

    const unresolved = [...claudeProp.critiques, ...chatgptProp.critiques];
    return {
      roundsCompleted,
      claudeProposal: claudeProp,
      chatgptProposal: chatgptProp,
      genuineAgreement: false,
      unresolvedDisagreements: unresolved,
    };
  }
}

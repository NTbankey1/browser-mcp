import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

import type { DebateResult } from "./debate-engine.js";
import type { AgentProposalPayload } from "./protocol.js";

export interface ProposalScore {
  correctness: number;
  evidence: number;
  feasibility: number;
  security: number;
  maintainability: number;
  performance: number;
  total: number;
}

export interface ConsensusDecision {
  id: string;
  taskId: string;
  selectedAgent: "claude" | "chatgpt";
  selectedProposal: AgentProposalPayload;
  rationale: string;
  scores: { claude: ProposalScore; chatgpt: ProposalScore };
  unresolvedDisagreements: string[];
  requiresUserApproval: boolean;
}

export class ConsensusEngine {
  constructor(private readonly db: DatabaseSync) {}

  scoreProposal(p: AgentProposalPayload): ProposalScore {
    const correctness = p.steps.length > 0 ? 0.85 : 0.5;
    const evidence = Math.min(1, 0.3 + p.evidence.length * 0.2);
    const feasibility =
      p.steps.length > 0 && p.steps.length <= 10 ? 0.85 : 0.65;
    const security =
      p.securityConcerns.length === 0
        ? 0.9
        : Math.max(0.2, 0.8 - p.securityConcerns.length * 0.2);
    const maintainability = 0.8;
    const performance = 0.8;

    const total =
      correctness * 0.25 +
      evidence * 0.2 +
      feasibility * 0.2 +
      security * 0.15 +
      maintainability * 0.1 +
      performance * 0.1;

    return {
      correctness,
      evidence,
      feasibility,
      security,
      maintainability,
      performance,
      total: Number(total.toFixed(4)),
    };
  }

  decide(taskId: string, debate: DebateResult): ConsensusDecision {
    const claudeScore = this.scoreProposal(debate.claudeProposal);
    const chatgptScore = this.scoreProposal(debate.chatgptProposal);

    const selectedAgent: "claude" | "chatgpt" =
      claudeScore.total >= chatgptScore.total ? "claude" : "chatgpt";
    const selectedProposal =
      selectedAgent === "claude"
        ? debate.claudeProposal
        : debate.chatgptProposal;
    const selectedScore =
      selectedAgent === "claude" ? claudeScore : chatgptScore;

    // Security gate cannot be overridden by high score
    const securityBlocked = selectedScore.security < 0.5;
    const insufficientEvidence = selectedProposal.evidence.length === 0;
    const requiresUserApproval = securityBlocked || insufficientEvidence;

    const rationale = [
      `Selected ${selectedAgent} proposal (score=${selectedScore.total}).`,
      debate.genuineAgreement
        ? "Both agents reached genuine agreement."
        : `Unresolved disagreements: ${debate.unresolvedDisagreements.length}.`,
      securityBlocked
        ? "Escalated to user: security score below threshold."
        : "",
      insufficientEvidence
        ? "Escalated to user: insufficient supporting evidence."
        : "",
    ]
      .filter(Boolean)
      .join(" ");

    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO consensus_decisions (id, task_id, selected_option, rationale, scores_json, unresolved_disagreements, requires_user_approval, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        taskId,
        selectedAgent,
        rationale,
        JSON.stringify({ claude: claudeScore, chatgpt: chatgptScore }),
        JSON.stringify(debate.unresolvedDisagreements),
        requiresUserApproval ? 1 : 0,
        Date.now(),
      );

    return {
      id,
      taskId,
      selectedAgent,
      selectedProposal,
      rationale,
      scores: { claude: claudeScore, chatgpt: chatgptScore },
      unresolvedDisagreements: debate.unresolvedDisagreements,
      requiresUserApproval,
    };
  }
}

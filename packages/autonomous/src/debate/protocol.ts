import { z } from "zod";

export const MessageTypeSchema = z.enum([
  "task_request",
  "independent_analysis",
  "proposal",
  "critique",
  "revision",
  "evidence",
  "agreement",
  "disagreement",
  "final_decision",
  "execution_report",
  "review_report",
  "error",
]);

export type MessageType = z.infer<typeof MessageTypeSchema>;

export const AgentProposalPayloadSchema = z.object({
  summary: z.string().min(1),
  approach: z.string().min(1),
  steps: z.array(z.string()).default([]),
  evidence: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  critiques: z.array(z.string()).default([]),
  agreesWithOther: z.boolean().default(false),
  securityConcerns: z.array(z.string()).default([]),
});

export type AgentProposalPayload = z.infer<typeof AgentProposalPayloadSchema>;

export const AgentMessageSchema = z.object({
  message_id: z.string().uuid(),
  task_id: z.string().min(1),
  round: z.number().int().min(0).max(3),
  sender: z.enum(["orchestrator", "claude", "chatgpt"]),
  receiver: z.enum(["orchestrator", "claude", "chatgpt", "all"]),
  message_type: MessageTypeSchema,
  timestamp: z.number().int(),
  payload: z.record(z.string(), z.unknown()),
  correlation_id: z.string().min(1),
});

export type AgentMessage = z.infer<typeof AgentMessageSchema>;

export function extractStructuredPayload(
  raw: string,
): { ok: true; data: AgentProposalPayload } | { ok: false; error: string } {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { ok: false, error: "No JSON object found in agent response" };
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const validated = AgentProposalPayloadSchema.safeParse(parsed);
    if (!validated.success) {
      return { ok: false, error: validated.error.message };
    }
    return { ok: true, data: validated.data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid JSON",
    };
  }
}

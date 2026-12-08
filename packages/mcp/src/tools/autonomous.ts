import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

export const AutonomousRunInputSchema = z.object({
  task: z.string().min(1, "task is required"),
  workspace: z.string().min(1).optional(),
  autonomy_level: z.enum(["supervised", "autonomous"]).default("supervised"),
  max_debate_rounds: z.number().int().min(1).max(3).default(3),
  require_verification: z.boolean().default(true),
});

export const AutonomousStatusInputSchema = z.object({
  task_id: z.string().min(1).optional(),
});

export const AutonomousCancelInputSchema = z.object({
  task_id: z.string().min(1, "task_id is required"),
});

export function autonomousTools(): Tool[] {
  return [
    {
      name: "autonomous_run",
      description:
        "Run an autonomous multi-agent workflow (Claude + ChatGPT via existing Browser MCP session) with debate, consensus, local execution, and verification.",
      inputSchema: {
        type: "object",
        properties: {
          task: {
            type: "string",
            description: "Required user task description",
          },
          workspace: {
            type: "string",
            description: "Optional permitted workspace root path",
          },
          autonomy_level: {
            type: "string",
            enum: ["supervised", "autonomous"],
            description: "Execution mode (default: supervised)",
          },
          max_debate_rounds: {
            type: "number",
            description: "Maximum debate rounds (1-3, default: 3)",
          },
          require_verification: {
            type: "boolean",
            description:
              "Whether to require verification checks (default: true)",
          },
        },
        required: ["task"],
      },
      annotations: {
        title: "Autonomous Run",
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
      },
    },
    {
      name: "autonomous_status",
      description:
        "Query the status of autonomous tasks or a specific task_id.",
      inputSchema: {
        type: "object",
        properties: {
          task_id: {
            type: "string",
            description: "Optional task ID to inspect",
          },
        },
      },
      annotations: {
        title: "Autonomous Status",
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    {
      name: "autonomous_cancel",
      description: "Safely cancel a running autonomous task by task_id.",
      inputSchema: {
        type: "object",
        properties: {
          task_id: { type: "string", description: "Task ID to cancel" },
        },
        required: ["task_id"],
      },
      annotations: {
        title: "Autonomous Cancel",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
  ];
}

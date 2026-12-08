import { z } from "zod";

export const AutonomousConfigSchema = z.object({
  workspaceRoot: z.string().min(1),
  dbPath: z.string().min(1).default(".browsermcp/autonomous.db"),
  claudeUrl: z.string().url().default("https://claude.ai/new"),
  chatgptUrl: z.string().url().default("https://chatgpt.com/"),
  maxDebateRounds: z.number().int().min(1).max(3).default(3),
  maxTaskRetries: z.number().int().min(0).max(5).default(3),
  maxRecoveryRounds: z.number().int().min(0).max(5).default(3),
  agentTimeoutMs: z.number().int().min(1000).default(120_000),
  dashboardPort: z.number().int().min(1024).max(65535).default(3456),
  allowedCommands: z
    .array(z.string())
    .default([
      "pnpm",
      "npm",
      "node",
      "git",
      "vitest",
      "tsc",
      "oxlint",
      "oxfmt",
      "ls",
      "cat",
    ]),
});

export type AutonomousConfig = z.infer<typeof AutonomousConfigSchema>;

export function loadConfig(
  input: Partial<AutonomousConfig> & { workspaceRoot: string },
): AutonomousConfig {
  return AutonomousConfigSchema.parse(input);
}

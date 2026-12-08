export const TASK_STATES = [
  "CREATED",
  "ANALYZING",
  "DEBATING",
  "CONSENSUS",
  "PLANNING",
  "EXECUTING",
  "VERIFYING",
  "RECOVERING",
  "WAITING_FOR_USER",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "ROLLED_BACK",
] as const;

export type TaskState = (typeof TASK_STATES)[number];

const ALLOWED_TRANSITIONS: Record<TaskState, readonly TaskState[]> = {
  CREATED: ["ANALYZING", "CANCELLED", "FAILED"],
  ANALYZING: ["DEBATING", "WAITING_FOR_USER", "FAILED", "CANCELLED"],
  DEBATING: ["CONSENSUS", "WAITING_FOR_USER", "FAILED", "CANCELLED"],
  CONSENSUS: ["PLANNING", "WAITING_FOR_USER", "FAILED", "CANCELLED"],
  PLANNING: ["EXECUTING", "WAITING_FOR_USER", "FAILED", "CANCELLED"],
  EXECUTING: [
    "VERIFYING",
    "RECOVERING",
    "WAITING_FOR_USER",
    "FAILED",
    "CANCELLED",
    "ROLLED_BACK",
  ],
  VERIFYING: ["COMPLETED", "RECOVERING", "FAILED", "ROLLED_BACK"],
  RECOVERING: [
    "EXECUTING",
    "VERIFYING",
    "WAITING_FOR_USER",
    "FAILED",
    "ROLLED_BACK",
  ],
  WAITING_FOR_USER: [
    "ANALYZING",
    "DEBATING",
    "CONSENSUS",
    "PLANNING",
    "EXECUTING",
    "CANCELLED",
    "FAILED",
  ],
  COMPLETED: [],
  FAILED: ["ROLLED_BACK"],
  CANCELLED: [],
  ROLLED_BACK: [],
};

export function isValidTransition(from: TaskState, to: TaskState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertValidTransition(from: TaskState, to: TaskState): void {
  if (!isValidTransition(from, to)) {
    throw new Error(`Invalid task state transition: ${from} -> ${to}`);
  }
}

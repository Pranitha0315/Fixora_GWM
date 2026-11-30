/**
 * Day12 Smart Advisor contracts, mirrored from the verified backend sources:
 * - `Fixora.Manager.Api/Controllers/ManagerControllers.cs` (`AdvisorController`, l.160-169, `Policies.Staff`)
 * - `Fixora.Manager.Application/Advisor/AdvisorService.cs` (DTO records l.12-19, ActAsync l.170, ChatAsync l.280)
 * - `Fixora.Manager.Application/Advisor/Detectors.cs` (the seven detectors)
 * - `Fixora.Manager.Domain/Advisor.cs` (`InsightSeverity`, `InsightStatus`)
 */

/** The seven insight types ("detector" values) produced by `AdvisorDetectors`. */
export const INSIGHT_TYPES = [
  'IdleSlot',
  'ComebackSpike',
  'StockOut',
  'RevenueDrop',
  'ChurnRisk',
  'UnpaidInvoice',
  'NoShow',
] as const;
export type InsightType = (typeof INSIGHT_TYPES)[number];

export const INSIGHT_SEVERITIES = ['Low', 'Medium', 'High'] as const;
export type InsightSeverity = (typeof INSIGHT_SEVERITIES)[number];

export const INSIGHT_STATUSES = ['Open', 'Actioned', 'Dismissed'] as const;
export type InsightStatus = (typeof INSIGHT_STATUSES)[number];

/** Action types the detectors can attach (`ActionType`). */
export const ACTION_TYPES = [
  'CreatePromo',
  'ReviewMechanic',
  'OrderParts',
  'ViewBreakdown',
  'OfferServicePlan',
  'SendReminder',
  'EnableDeposit',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export interface Insight {
  readonly id: string;
  /** Raw backend value; may be outside the seven known types. */
  readonly detector: string;
  readonly severity: InsightSeverity;
  readonly title: string;
  readonly narrative: string;
  readonly narrativeTa: string;
  readonly evidence: Readonly<Record<string, string>>;
  readonly sampleSize: number;
  readonly rupeeImpact: number;
  readonly actionType: string;
  readonly actionLabel: string;
  readonly status: InsightStatus;
  readonly feedback: number;
}

export interface ActionOutcome {
  readonly actionId: string;
  readonly actionType: string;
  readonly outcomeLabel: string | null;
  readonly outcomeValue: number | null;
  readonly createdAt: string;
}

export interface Briefing {
  /** DateOnly yyyy-MM-dd */
  readonly weekStart: string;
  readonly summary: string;
  readonly summaryTa: string;
  readonly insights: readonly Insight[];
  readonly lastWeekOutcomes: readonly ActionOutcome[];
  readonly earningsThisMonth: number;
}

export interface AdvisorActResult {
  readonly actionId: string;
  readonly actionType: string;
  readonly result: string;
}

/**
 * Intents the backend chat can return (AdvisorService.ChatAsync): "ai" means a
 * generated answer; the rest are template answers. Anything else is treated as
 * "unknown" and never shown as an AI answer.
 */
export const CHAT_INTENTS = ['ai', 'mechanic', 'revenue', 'slots', 'stock', 'unknown'] as const;
export type ChatIntent = (typeof CHAT_INTENTS)[number];
export const AI_CHAT_INTENT: ChatIntent = 'ai';

export interface ChatAnswer {
  readonly answer: string;
  readonly intent: string;
  readonly numbers: Readonly<Record<string, string>>;
}

/** POST insights/{id}/act body; every field optional on the backend. */
export type AdvisorActRequest = Record<string, never>;

export interface ChatMessage {
  readonly id: number;
  readonly role: 'manager' | 'advisor';
  readonly text: string;
  readonly intent?: string;
}

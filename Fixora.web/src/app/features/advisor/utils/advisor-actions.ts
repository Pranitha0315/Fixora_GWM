import { INSIGHT_TYPES } from '../models/advisor.model';
import type { InsightType } from '../models/advisor.model';

/** Explicit allowlist of internal destinations for action links. */
export const ACTION_LINKS: Readonly<Record<string, { route: string; label: string }>> = {
  ViewBreakdown: { route: '/reports', label: 'Open reports' },
  ReviewMechanic: { route: '/mechanics', label: 'Open mechanics' },
  OrderParts: { route: '/spare-parts', label: 'Open spare parts' },
  SendReminder: { route: '/billing', label: 'Open billing' },
  OfferServicePlan: { route: '/advisor/service-plan', label: 'View service-plan demo (mock)' },
};

export function actionLinkFor(actionType: string): { route: string; label: string } | null {
  return Object.prototype.hasOwnProperty.call(ACTION_LINKS, actionType)
    ? ACTION_LINKS[actionType]
    : null;
}

/**
 * Backend actions that may be executed from the web UI. Everything else is
 * unavailable with a documented reason (see ADVISOR-ACTION-SAFETY-REVIEW.md).
 */
export const EXECUTABLE_ACTIONS: readonly string[] = ['ReviewMechanic'];

export const ACTION_RESTRICTION_REASONS: Readonly<Record<string, string>> = {
  CreatePromo:
    'Restricted: this creates a campaign record and a platform-fee ledger entry for every customer, with no duplicate or concurrency protection and no real message delivery.',
  OrderParts:
    'Restricted: this places a real parts order, and parts-order mutations remain restricted from Day09.',
  OfferServicePlan:
    'Unavailable: the backend only records the action and reports a mock service-plan offer.',
  SendReminder:
    'Unavailable: the backend only records the action; no reminder is actually sent.',
  EnableDeposit:
    'Unavailable: the backend only records the action; no booking deposit setting is changed.',
  ViewBreakdown: 'No change is made for this action; use the link instead.',
};

export function restrictionReason(actionType: string): string {
  return (
    ACTION_RESTRICTION_REASONS[actionType] ??
    'Unavailable: this action type is not recognised by the web app.'
  );
}

export function isKnownInsightType(detector: string): detector is InsightType {
  return (INSIGHT_TYPES as readonly string[]).includes(detector);
}

export const INSIGHT_TYPE_LABELS: Readonly<Record<InsightType, string>> = {
  IdleSlot: 'Idle bay slot',
  ComebackSpike: 'Comeback spike',
  StockOut: 'Stock-out risk',
  RevenueDrop: 'Revenue drop',
  ChurnRisk: 'Customer churn risk',
  UnpaidInvoice: 'Unpaid invoices',
  NoShow: 'Booking no-shows',
};

/** Human labels for evidence keys the backend detectors emit. */
export const EVIDENCE_LABELS: Readonly<Record<string, string>> = {
  day: 'Day',
  window: 'Time window',
  idlePct: 'Idle (%)',
  idleHours: 'Idle bay-hours',
  mechanic: 'Mechanic',
  comebacks: 'Comebacks',
  topService: 'Most common service',
  part: 'Part',
  quantity: 'In stock',
  suggestedQty: 'Suggested order quantity',
  thisWeek: 'Revenue this week (Rs)',
  avg: '4-week average (Rs)',
  dropPct: 'Drop (%)',
  customers: 'Customers',
  invoices: 'Unpaid invoices',
  amount: 'Unpaid amount (Rs)',
  maxDays: 'Oldest unpaid (days)',
  noShows: 'No-shows',
  appointments: 'Appointments',
};

/** Identifier-only keys are never displayed. */
export const HIDDEN_EVIDENCE_KEYS: readonly string[] = ['partId', 'mechanicId'];

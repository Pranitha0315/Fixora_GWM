import type { AuthRole } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import type { Briefing, Insight } from '../models/advisor.model';

/** Test-only fixtures. Never imported by production code. */
export const I1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
export const I2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
export const ACT_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
export const PART = '44444444-4444-4444-8444-444444444444';
export const MECH = '33333333-3333-4333-8333-333333333333';

/** One sample per backend detector (Detectors.cs). */
export const DETECTOR_SAMPLES: Record<string, { actionType: string; actionLabel: string; evidence: Record<string, string> }> = {
  IdleSlot: { actionType: 'CreatePromo', actionLabel: 'Create promo', evidence: { day: 'Tuesday', window: '10:00-12:00', idlePct: '62', idleHours: '12' } },
  ComebackSpike: { actionType: 'ReviewMechanic', actionLabel: 'Review mechanic', evidence: { mechanicId: MECH, mechanic: 'Mech One', comebacks: '3', topService: 'Brakes' } },
  StockOut: { actionType: 'OrderParts', actionLabel: 'Order parts', evidence: { partId: PART, part: 'Brake pad', quantity: '2', suggestedQty: '8' } },
  RevenueDrop: { actionType: 'ViewBreakdown', actionLabel: 'View breakdown', evidence: { thisWeek: '10000', avg: '15000', dropPct: '33' } },
  ChurnRisk: { actionType: 'OfferServicePlan', actionLabel: 'Offer service plan', evidence: { customers: '12' } },
  UnpaidInvoice: { actionType: 'SendReminder', actionLabel: 'Send reminder / instalments', evidence: { invoices: '6', amount: '60000', maxDays: '25' } },
  NoShow: { actionType: 'EnableDeposit', actionLabel: 'Enable booking deposit', evidence: { noShows: '5', appointments: '20' } },
};

export function rawInsight(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: I1,
    detector: 'ComebackSpike',
    severity: 'High',
    title: 'Mech One: 3 comeback jobs',
    narrative: 'Narrative text',
    narrativeTa: 'தமிழ்',
    evidence: DETECTOR_SAMPLES['ComebackSpike'].evidence,
    sampleSize: 8,
    rupeeImpact: 15000,
    actionType: 'ReviewMechanic',
    actionLabel: 'Review mechanic',
    status: 'Open',
    feedback: 0,
    ...overrides,
  };
}

export function rawBriefing(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    weekStart: '2026-11-23',
    summary: '1 insight(s) this week, 1 high priority. Top: Mech One: 3 comeback jobs.',
    summaryTa: 'தமிழ்',
    insights: [rawInsight()],
    lastWeekOutcomes: [],
    earningsThisMonth: 0,
    ...overrides,
  };
}

export function insight(overrides: Record<string, unknown> = {}): Insight {
  return rawInsight(overrides) as unknown as Insight;
}

export function briefing(overrides: Record<string, unknown> = {}): Briefing {
  return rawBriefing(overrides) as unknown as Briefing;
}

export function makeSession(id = 'mgr-001', roles: readonly AuthRole[] = ['Manager']): AuthSession {
  return {
    accessToken: `token-${id}`,
    expiresAt: Date.now() + 3_600_000,
    user: { id, displayName: 'Test Manager', email: `${id}@fixora.test`, roles },
  };
}

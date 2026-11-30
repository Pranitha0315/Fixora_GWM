/** Test-only fixtures. Never imported by production code. */
export const MECH_1 = '33333333-3333-4333-8333-333333333333';
export const PART_1 = '44444444-4444-4444-8444-444444444444';

export function rawMetrics(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    weekStart: '2026-11-23',
    revenueThisWeek: 15000.5,
    revenueFourWeekAvg: 12000,
    slots: [{ day: 'Tuesday', window: '10:00-12:00', idlePct: 0.4, idleHours: 2.5, sampleDays: 4 }],
    comebacks: [{ mechanicId: MECH_1, name: 'Mech One', comebacks: 1, jobs: 8, services: ['Oil change'] }],
    garageComebackRate: 0.05,
    stock: [{ partId: PART_1, name: 'Filter', quantity: 2, daysLeft: 6.5, jobsLastMonth: 9, unitCost: 450 }],
    churnRiskCustomers: 3,
    unpaidInvoices: 2,
    unpaidAmount: 2181,
    maxUnpaidDays: 9,
    appointmentsLast4Weeks: 40,
    noShowsLast4Weeks: 2,
    averageJobValue: 5400.25,
    ...overrides,
  };
}

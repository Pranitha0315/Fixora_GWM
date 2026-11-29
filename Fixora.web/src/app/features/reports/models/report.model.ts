/**
 * Day11 reports contract. The only verified manager reporting endpoint is
 * `GET api/v1/manager/advisor/metrics` (`AdvisorController.Metrics`,
 * `Policies.Staff`) returning `WeeklyMetrics`
 * (`Fixora.Manager.Application/Advisor/Detectors.cs`).
 *
 * It takes NO date parameters: windows are fixed by the backend (rolling
 * last 7 days vs previous 4 weeks; appointments last 28 days). There is no
 * manager loyalty-analytics or campaign-listing endpoint.
 */
export interface SlotUtilisation {
  readonly day: string;
  readonly window: string;
  readonly idlePct: number;
  readonly idleHours: number;
  readonly sampleDays: number;
}

export interface MechanicComebacks {
  readonly mechanicId: string;
  readonly name: string;
  readonly comebacks: number;
  readonly jobs: number;
  readonly services: readonly string[];
}

export interface StockRisk {
  readonly partId: string;
  readonly name: string;
  readonly quantity: number;
  readonly daysLeft: number;
  readonly jobsLastMonth: number;
  readonly unitCost: number;
}

export interface WeeklyMetrics {
  /** DateOnly (yyyy-MM-dd), Monday of the current week in UTC. */
  readonly weekStart: string;
  readonly revenueThisWeek: number;
  readonly revenueFourWeekAvg: number;
  readonly slots: readonly SlotUtilisation[];
  readonly comebacks: readonly MechanicComebacks[];
  readonly garageComebackRate: number;
  readonly stock: readonly StockRisk[];
  readonly churnRiskCustomers: number;
  readonly unpaidInvoices: number;
  readonly unpaidAmount: number;
  readonly maxUnpaidDays: number;
  readonly appointmentsLast4Weeks: number;
  readonly noShowsLast4Weeks: number;
  readonly averageJobValue: number;
}

import type {
  MechanicComebacks,
  SlotUtilisation,
  StockRisk,
  WeeklyMetrics,
} from '../models/report.model';

export class MetricsResponseError extends Error {
  constructor(readonly field: string) {
    super(`Invalid metrics response: ${field}`);
    this.name = 'MetricsResponseError';
  }
}

const GUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, f: string, opts: { int?: boolean; min?: number } = {}): number {
  if (
    typeof v !== 'number' ||
    !Number.isFinite(v) ||
    (opts.int === true && !Number.isSafeInteger(v)) ||
    v < (opts.min ?? 0)
  ) {
    throw new MetricsResponseError(f);
  }
  return v;
}

function str(v: unknown, f: string): string {
  if (typeof v !== 'string') {
    throw new MetricsResponseError(f);
  }
  return v;
}

function arr(v: unknown, f: string): readonly unknown[] {
  if (!Array.isArray(v)) {
    throw new MetricsResponseError(f);
  }
  return v;
}

function rec(v: unknown, f: string): Record<string, unknown> {
  if (!isRecord(v)) {
    throw new MetricsResponseError(f);
  }
  return v;
}

function slot(v: unknown, i: number): SlotUtilisation {
  const r = rec(v, `slots[${i}]`);
  return {
    day: str(r['day'], `slots[${i}].day`),
    window: str(r['window'], `slots[${i}].window`),
    idlePct: num(r['idlePct'], `slots[${i}].idlePct`),
    idleHours: num(r['idleHours'], `slots[${i}].idleHours`),
    sampleDays: num(r['sampleDays'], `slots[${i}].sampleDays`, { int: true }),
  };
}

function comeback(v: unknown, i: number): MechanicComebacks {
  const r = rec(v, `comebacks[${i}]`);
  const id = str(r['mechanicId'], `comebacks[${i}].mechanicId`);
  if (!GUID.test(id)) {
    throw new MetricsResponseError(`comebacks[${i}].mechanicId`);
  }
  return {
    mechanicId: id,
    name: str(r['name'], `comebacks[${i}].name`),
    comebacks: num(r['comebacks'], `comebacks[${i}].comebacks`, { int: true }),
    jobs: num(r['jobs'], `comebacks[${i}].jobs`, { int: true }),
    services: arr(r['services'], `comebacks[${i}].services`).map((s, j) =>
      str(s, `comebacks[${i}].services[${j}]`),
    ),
  };
}

function stock(v: unknown, i: number): StockRisk {
  const r = rec(v, `stock[${i}]`);
  const id = str(r['partId'], `stock[${i}].partId`);
  if (!GUID.test(id)) {
    throw new MetricsResponseError(`stock[${i}].partId`);
  }
  return {
    partId: id,
    name: str(r['name'], `stock[${i}].name`),
    quantity: num(r['quantity'], `stock[${i}].quantity`, { int: true, min: -2147483648 }),
    daysLeft: num(r['daysLeft'], `stock[${i}].daysLeft`),
    jobsLastMonth: num(r['jobsLastMonth'], `stock[${i}].jobsLastMonth`, { int: true }),
    unitCost: num(r['unitCost'], `stock[${i}].unitCost`),
  };
}

function unique(items: readonly { id: string }[], f: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    const key = item.id.toLowerCase();
    if (seen.has(key)) {
      throw new MetricsResponseError(`${f} duplicate`);
    }
    seen.add(key);
  }
}

export function validateWeeklyMetrics(data: unknown): WeeklyMetrics {
  const r = rec(data, 'root');
  const weekStart = str(r['weekStart'], 'weekStart');
  if (!DATE_ONLY.test(weekStart) || !Number.isFinite(Date.parse(`${weekStart}T00:00:00Z`))) {
    throw new MetricsResponseError('weekStart');
  }
  const comebacks = arr(r['comebacks'], 'comebacks').map(comeback);
  const stockRisks = arr(r['stock'], 'stock').map(stock);
  unique(comebacks.map((c) => ({ id: c.mechanicId })), 'comebacks');
  unique(stockRisks.map((s) => ({ id: s.partId })), 'stock');

  return {
    weekStart,
    revenueThisWeek: num(r['revenueThisWeek'], 'revenueThisWeek'),
    revenueFourWeekAvg: num(r['revenueFourWeekAvg'], 'revenueFourWeekAvg'),
    slots: arr(r['slots'], 'slots').map(slot),
    comebacks,
    garageComebackRate: num(r['garageComebackRate'], 'garageComebackRate'),
    stock: stockRisks,
    churnRiskCustomers: num(r['churnRiskCustomers'], 'churnRiskCustomers', { int: true }),
    unpaidInvoices: num(r['unpaidInvoices'], 'unpaidInvoices', { int: true }),
    unpaidAmount: num(r['unpaidAmount'], 'unpaidAmount'),
    maxUnpaidDays: num(r['maxUnpaidDays'], 'maxUnpaidDays', { int: true }),
    appointmentsLast4Weeks: num(r['appointmentsLast4Weeks'], 'appointmentsLast4Weeks', { int: true }),
    noShowsLast4Weeks: num(r['noShowsLast4Weeks'], 'noShowsLast4Weeks', { int: true }),
    averageJobValue: num(r['averageJobValue'], 'averageJobValue'),
  };
}

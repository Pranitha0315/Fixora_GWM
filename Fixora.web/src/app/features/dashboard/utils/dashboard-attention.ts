import type { DashboardData } from '../models/dashboard.model';

export type AttentionTone = 'danger' | 'warning' | 'primary' | 'info';

/** One thing the manager should do next, with where to do it. */
export interface AttentionItem {
  readonly key: string;
  readonly count: number;
  readonly text: string;
  readonly action: string;
  readonly route: string;
  readonly tone: AttentionTone;
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/**
 * Turns the dashboard counts into a short to-do list, most urgent first.
 * Only counts above zero become items; an empty list means nothing is waiting.
 */
export function buildAttentionItems(d: DashboardData): readonly AttentionItem[] {
  const items: AttentionItem[] = [
    {
      key: 'sos',
      count: d.openSos,
      text: `${d.openSos} roadside ${plural(d.openSos, 'SOS is', 'SOS requests are')} waiting for help`,
      action: 'Respond',
      route: '/sos',
      tone: 'danger',
    },
    {
      key: 'bookings',
      count: d.pendingBookings,
      text: `${d.pendingBookings} booking ${plural(d.pendingBookings, 'request needs', 'requests need')} your confirmation`,
      action: 'Review bookings',
      route: '/bookings',
      tone: 'warning',
    },
    {
      key: 'proposals',
      count: d.proposalsToReview,
      text: `${d.proposalsToReview} mechanic ${plural(d.proposalsToReview, 'proposal needs', 'proposals need')} pricing before the customer sees it`,
      action: 'Open FixProof',
      route: '/job-cards/fixproof',
      tone: 'primary',
    },
    {
      key: 'release',
      count: d.approvalsToRelease,
      text: `${d.approvalsToRelease} customer-approved ${plural(d.approvalsToRelease, 'job is', 'jobs are')} ready to release to the mechanic`,
      action: 'Release work',
      route: '/job-cards/fixproof',
      tone: 'primary',
    },
    {
      key: 'changes',
      count: d.changeRequestsToReview,
      text: `${d.changeRequestsToReview} customer change ${plural(d.changeRequestsToReview, 'request needs', 'requests need')} a reply`,
      action: 'Review changes',
      route: '/job-cards/fixproof',
      tone: 'warning',
    },
    {
      key: 'invoices',
      count: d.unpaidInvoices,
      text: `${d.unpaidInvoices} ${plural(d.unpaidInvoices, 'invoice is', 'invoices are')} waiting for payment`,
      action: 'Open billing',
      route: '/billing',
      tone: 'info',
    },
    {
      key: 'stock',
      count: d.lowStockParts,
      text: `${d.lowStockParts} ${plural(d.lowStockParts, 'part is', 'parts are')} low in stock`,
      action: 'Check inventory',
      route: '/inventory',
      tone: 'warning',
    },
  ];
  return items.filter((i) => i.count > 0);
}

import { buildAttentionItems } from './dashboard-attention';
import type { DashboardData } from '../models/dashboard.model';

const zero: DashboardData = {
  todayBookings: 0,
  pendingBookings: 0,
  activeJobs: 0,
  proposalsToReview: 0,
  approvalsToRelease: 0,
  changeRequestsToReview: 0,
  openSos: 0,
  lowStockParts: 0,
  unpaidInvoices: 0,
  revenueThisWeek: 0,
  revenueLastWeek: 0,
  platformEarningsThisMonth: 0,
};

describe('buildAttentionItems', () => {
  it('DA-01 returns nothing when nothing is waiting', () => {
    expect(buildAttentionItems(zero)).toEqual([]);
  });

  it('DA-02 lists only non-zero counts, SOS first', () => {
    const items = buildAttentionItems({ ...zero, pendingBookings: 2, openSos: 1, lowStockParts: 3 });
    expect(items.map((i) => i.key)).toEqual(['sos', 'bookings', 'stock']);
    expect(items[0].route).toBe('/sos');
    expect(items[1].text).toBe('2 booking requests need your confirmation');
  });

  it('DA-03 uses singular wording for one item', () => {
    const [item] = buildAttentionItems({ ...zero, unpaidInvoices: 1 });
    expect(item.text).toBe('1 invoice is waiting for payment');
    expect(item.route).toBe('/billing');
  });
});

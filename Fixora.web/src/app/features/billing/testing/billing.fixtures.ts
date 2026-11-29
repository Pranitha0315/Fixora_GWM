import type { AuthRole } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import type { Invoice } from '../models/invoice.model';

/** Test-only fixtures. Never imported by production code. */
export const INV_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const INV_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const JOB_1 = '11111111-1111-4111-8111-111111111111';
export const CUST_1 = '22222222-2222-4222-8222-222222222222';

export function rawInvoice(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: INV_A,
    number: 'INV-0001',
    jobCardId: JOB_1,
    customerId: CUST_1,
    subtotal: 1000,
    tax: 90.5,
    loyaltyDiscount: 0,
    total: 1090.5,
    status: 'Unpaid',
    paymentMethod: null,
    issuedAt: '2026-11-28T10:00:00',
    paidAt: null,
    lines: [{ description: 'Service', qty: 1, unitPrice: 1000, amount: 1000 }],
    ...overrides,
  };
}

export function invoice(overrides: Record<string, unknown> = {}): Invoice {
  return rawInvoice(overrides) as unknown as Invoice;
}

export function paidInvoice(id = INV_A, method = 'Cash', number = 'INV-0001'): Invoice {
  return invoice({ id, number, status: 'Paid', paymentMethod: method, paidAt: '2026-11-28T11:00:00' });
}

export function makeSession(id = 'mgr-001', roles: readonly AuthRole[] = ['Manager']): AuthSession {
  return {
    accessToken: `token-${id}`,
    expiresAt: Date.now() + 3_600_000,
    user: { id, displayName: 'Test Manager', email: `${id}@fixora.test`, roles },
  };
}

import type { AuthSession } from '../../../core/models/auth-session.model';
import type { AuthRole } from '../../../core/models/auth-role.model';
import type { SosRequest, SosStatus } from '../models/sos.model';

/** Test-only fixtures. Never imported by production code. */
export const SOS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const SOS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const SOS_C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const CUSTOMER_1 = '11111111-1111-4111-8111-111111111111';
export const MECHANIC_1 = '22222222-2222-4222-8222-222222222222';

export function rawSos(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: SOS_A,
    customerId: CUSTOMER_1,
    customerName: 'Test Customer',
    customerPhone: '0000000000',
    vehicleId: null,
    vehicleLabel: 'Test Hatchback',
    lat: 6.9271,
    lng: 79.8612,
    category: 'FlatTyre',
    note: null,
    status: 'Received',
    receivedAt: '2026-11-28T10:00:00',
    assignedMechanicId: null,
    driveSenseContext: null,
    history: [
      {
        status: 'Received',
        actorRole: 'Customer',
        at: '2026-11-28T10:00:00',
        note: null,
      },
    ],
    ...overrides,
  };
}

export function sos(overrides: Partial<SosRequest> = {}): SosRequest {
  return rawSos(overrides as Record<string, unknown>) as unknown as SosRequest;
}

/** Builds a request in `status` whose history ends with that status. */
export function sosInStatus(
  status: SosStatus,
  id = SOS_A,
  extra: Partial<SosRequest> = {},
): SosRequest {
  const history = [
    {
      status: 'Received' as SosStatus,
      actorRole: 'Customer',
      at: '2026-11-28T10:00:00',
      note: null as string | null,
    },
  ];
  if (status !== 'Received') {
    history.push({
      status,
      actorRole: 'Manager',
      at: '2026-11-28T10:05:00',
      note: null,
    });
  }
  return sos({ id, status, history, ...extra });
}

export function makeSession(
  id = 'mgr-001',
  roles: readonly AuthRole[] = ['Manager'],
): AuthSession {
  return {
    accessToken: `token-${id}`,
    expiresAt: Date.now() + 3_600_000,
    user: {
      id,
      displayName: 'Test Manager',
      email: `${id}@fixora.test`,
      roles,
    },
  };
}

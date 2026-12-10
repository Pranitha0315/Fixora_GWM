import type { SosStatus } from '../models/sos.model';

/** Mirrors `SosRequest.Allowed` in `Fixora.Customer.Domain/Sos.cs`. */
const ALLOWED: Readonly<Record<SosStatus, readonly SosStatus[]>> = {
  Received: ['Acknowledged', 'Dispatched', 'Cancelled'],
  Acknowledged: ['Dispatched', 'Resolved', 'Cancelled'],
  Dispatched: ['OnSite', 'Resolved', 'Cancelled'],
  OnSite: ['Resolved'],
  Resolved: [],
  Cancelled: [],
};

export function isTerminalSosStatus(status: SosStatus): boolean {
  return ALLOWED[status].length === 0;
}

export function isSosTransitionAllowed(
  from: SosStatus,
  to: SosStatus,
): boolean {
  return ALLOWED[from].includes(to);
}

/** Dedicated acknowledge endpoint is available only from Received. */
export function canAcknowledge(status: SosStatus): boolean {
  return isSosTransitionAllowed(status, 'Acknowledged');
}

/** Dedicated dispatch endpoint (assignment required). */
export function canDispatch(status: SosStatus): boolean {
  return isSosTransitionAllowed(status, 'Dispatched');
}

/**
 * Targets the generic status endpoint may be used for. Acknowledged and
 * Dispatched are excluded so the generic endpoint can never bypass the
 * dedicated acknowledgment / assignment flows.
 */
export function genericStatusTargets(from: SosStatus): readonly SosStatus[] {
  return ALLOWED[from].filter(
    (target) => target !== 'Acknowledged' && target !== 'Dispatched',
  );
}

/**
 * Day10 SOS contracts, mirrored from the verified backend sources:
 * - `Fixora.Customer.Contracts/CustomerDirectory.cs` (`SosDto`, `SosHistoryDto`)
 * - `Fixora.Manager.Api/Controllers/ManagerControllers.cs` (`SosDispatchController`,
 *   `NoteRequest`, `DispatchRequest`, `SosStatusRequest`)
 * - `Fixora.Customer.Domain/Sos.cs` (`SosStatus`, transition table)
 * - `Fixora.Customer.Application/Sos/SosService.cs`
 * - `Fixora.Shared.Contracts/Realtime.cs` (`sos.updated`)
 */

export const SOS_STATUSES = [
  'Received',
  'Acknowledged',
  'Dispatched',
  'OnSite',
  'Resolved',
  'Cancelled',
] as const;

export type SosStatus = (typeof SOS_STATUSES)[number];

export interface SosHistoryEntry {
  readonly status: SosStatus;
  readonly actorRole: string;
  readonly at: string;
  readonly note: string | null;
}

export interface SosRequest {
  readonly id: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly customerPhone: string;
  readonly vehicleId: string | null;
  readonly vehicleLabel: string | null;
  /** Nullable in the DTO (redacted for mechanics); always read defensively. */
  readonly lat: number | null;
  readonly lng: number | null;
  readonly category: string;
  readonly note: string | null;
  readonly status: SosStatus;
  readonly receivedAt: string;
  readonly assignedMechanicId: string | null;
  readonly driveSenseContext: string | null;
  readonly history: readonly SosHistoryEntry[];
}

/** POST /acknowledge body. */
export interface SosNoteRequest {
  readonly note: string | null;
}

/** POST /dispatch body. */
export interface SosDispatchRequest {
  readonly mechanicId: string;
  readonly note: string | null;
}

/** POST /status body. */
export interface SosStatusRequest {
  readonly status: SosStatus;
  readonly note: string | null;
}

export type SosView = 'open' | 'recent';

/** The backend returns at most 100 SOS requests (`Take(100)`). */
export const SOS_LIST_LIMIT = 100;

/**
 * Dispatch is enabled: `POST /api/v1/manager/sos/{id}/dispatch` now checks that
 * the mechanic exists (404), is active (409 mechanic_inactive) and is on duty
 * (409 mechanic_off_duty) before assigning. The page also offers only on-duty
 * mechanics. Tests can still switch it off through SOS_DISPATCH_EXECUTION.
 */
export const SOS_DISPATCH_EXECUTION_ENABLED: boolean = true;

export const SOS_DISPATCH_BLOCKER_MESSAGE =
  'Dispatch is restricted: the backend does not yet verify that the selected mechanic exists, is active and is eligible. Arrange dispatch with the garage team until this check is added.';

export type SosActionKind = 'acknowledge' | 'dispatch' | 'status';

export type SosReconcileOutcome =
  | 'applied'
  | 'not-applied'
  | 'changed-elsewhere'
  | 'unknown';

export const SOS_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  WontStart: "Won't start",
  FlatTyre: 'Flat tyre',
  Accident: 'Accident',
  Overheating: 'Overheating',
  Other: 'Other',
};

export const SOS_STATUS_LABELS: Readonly<Record<SosStatus, string>> = {
  Received: 'Received',
  Acknowledged: 'Acknowledged',
  Dispatched: 'Dispatched',
  OnSite: 'On site',
  Resolved: 'Resolved',
  Cancelled: 'Cancelled',
};

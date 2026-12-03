/** Manager mode / Auto mode (GET|PUT /api/v1/manager/control, POST .../seen). */
export const CONTROL_API = 'api/v1/manager/control';

/** How often the header re-reads the mode (Auto can start on its own when no manager is online). */
export const CONTROL_POLL_MS = 15_000;

export type ControlModeName = 'Manager' | 'Auto';

/** Something Auto mode did, or left for a manager (`held`). */
export interface AutoAction {
  readonly id: string;
  readonly at: string;
  readonly kind: string;
  readonly title: string;
  readonly detail: string;
  readonly held: boolean;
  readonly seen: boolean;
}

export interface ControlStatus {
  /** What a manager chose. */
  readonly mode: ControlModeName;
  /** What runs now: also Auto when Manager mode is chosen but no manager is online. */
  readonly effectiveMode: ControlModeName;
  readonly reason: string;
  readonly managersOnline: number;
  readonly autoSince: string | null;
  readonly autoTakesOverAt: string | null;
  readonly autoWhenAway: boolean;
  readonly awayMinutes: number;
  readonly holdAboveRupees: number;
  readonly autoBookings: boolean;
  readonly autoSos: boolean;
  readonly unseenActions: number;
  readonly heldWaiting: number;
  readonly recent: readonly AutoAction[];
}

export interface ControlUpdate {
  readonly mode: ControlModeName;
  readonly autoWhenAway: boolean;
  readonly awayMinutes: number;
  readonly holdAboveRupees: number;
  readonly autoBookings: boolean;
  readonly autoSos: boolean;
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const mode = (v: unknown): ControlModeName => (v === 'Auto' ? 'Auto' : 'Manager');

/** Reads the server answer defensively; null when it is not a control status. */
export function toControlStatus(raw: unknown): ControlStatus | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r['mode'] !== 'string' || typeof r['effectiveMode'] !== 'string') return null;
  const recent = Array.isArray(r['recent']) ? r['recent'] : [];
  return {
    mode: mode(r['mode']),
    effectiveMode: mode(r['effectiveMode']),
    reason: str(r['reason']),
    managersOnline: num(r['managersOnline']),
    autoSince: typeof r['autoSince'] === 'string' ? r['autoSince'] : null,
    autoTakesOverAt: typeof r['autoTakesOverAt'] === 'string' ? r['autoTakesOverAt'] : null,
    autoWhenAway: r['autoWhenAway'] === true,
    awayMinutes: num(r['awayMinutes']) || 5,
    holdAboveRupees: num(r['holdAboveRupees']),
    autoBookings: r['autoBookings'] === true,
    autoSos: r['autoSos'] === true,
    unseenActions: num(r['unseenActions']),
    heldWaiting: num(r['heldWaiting']),
    recent: recent
      .filter((a): a is Record<string, unknown> => a !== null && typeof a === 'object')
      .map((a) => ({
        id: str(a['id']),
        at: str(a['at']),
        kind: str(a['kind']),
        title: str(a['title']),
        detail: str(a['detail']),
        held: a['held'] === true,
        seen: a['seen'] === true,
      })),
  };
}

/** The server sends UTC; a value without a zone is UTC too. */
export function utcDate(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function settingsOf(s: ControlStatus): ControlUpdate {
  return {
    mode: s.mode,
    autoWhenAway: s.autoWhenAway,
    awayMinutes: s.awayMinutes,
    holdAboveRupees: s.holdAboveRupees,
    autoBookings: s.autoBookings,
    autoSos: s.autoSos,
  };
}

import { environment } from '../../../../environments/environment';

export const INVITATIONS_API = 'api/v1/manager/mechanics/invitations';

/** Pending | Accepted | Revoked | Expired (worked out by the server). */
export interface MechanicInvitation {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  /** 10-character code the mechanic types or opens from the link. */
  readonly token: string;
  readonly expiresAt: string;
  readonly status: string;
}

export interface CreateInvitation {
  readonly name: string;
  readonly phone: string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function toInvitation(raw: unknown): MechanicInvitation | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r['id'] !== 'string' || typeof r['token'] !== 'string') return null;
  return {
    id: str(r['id']),
    name: str(r['name']),
    phone: str(r['phone']),
    token: str(r['token']),
    expiresAt: str(r['expiresAt']),
    status: str(r['status']) || 'Pending',
  };
}

export function toInvitationList(raw: unknown): readonly MechanicInvitation[] {
  if (!Array.isArray(raw)) throw new Error('Invalid invitation list');
  return raw.map(toInvitation).filter((i): i is MechanicInvitation => i !== null);
}

/** Link that opens the mechanic app on its "Accept invitation" screen; null when no app URL is set. */
export function invitationLink(token: string, appUrl: string | null = environment.mechanicAppUrl ?? null): string | null {
  if (!appUrl) return null;
  return `${appUrl.replace(/\/+$/, '')}/#/invite/accept?token=${encodeURIComponent(token)}`;
}

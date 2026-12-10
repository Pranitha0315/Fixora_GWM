import { environment } from '../../../../environments/environment';

export const INVITATIONS_API = 'api/v1/manager/mechanics/invitations';

/** Pending | Accepted | Revoked | Expired (worked out by the server). */
export interface MechanicInvitation {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  /** Reserved login id (EMP-004) assigned when the invite is created. */
  readonly employeeCode: string;
  /** 10-character code the mechanic types or opens from the link. */
  readonly token: string;
  readonly expiresAt: string;
  readonly status: string;
  /** After create / resend only: "sent", "off" (no SMS gateway on the server) or "failed: reason". */
  readonly sms?: string | null;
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
    employeeCode: str(r['employeeCode']),
    token: str(r['token']),
    expiresAt: str(r['expiresAt']),
    status: str(r['status']) || 'Pending',
    sms: typeof r['sms'] === 'string' ? r['sms'] : null,
  };
}

/** 0771234567 / +94 77 123 4567 → 94771234567 (for WhatsApp links); null when not a Sri Lankan mobile. */
export function internationalPhone(phone: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = '94' + d.slice(1);
  else if (d.length === 9 && d.startsWith('7')) d = '94' + d;
  return d.length === 11 && d.startsWith('947') ? d : null;
}

/** The invite message the manager can also send on WhatsApp (free) from their own phone. */
export function invitationMessage(inv: Pick<MechanicInvitation, 'name' | 'token' | 'employeeCode'>, link: string | null): string {
  return `FIXORA: Hi ${inv.name}, join as mechanic. Invite code ${inv.token}, EMP ID ${inv.employeeCode}. Valid 7 days.`
    + (link ? ` Open ${link}` : '');
}

/** wa.me link that opens WhatsApp with the invite message ready to send; null when the number is not usable. */
export function whatsappLink(inv: Pick<MechanicInvitation, 'name' | 'token' | 'employeeCode' | 'phone'>, link: string | null): string | null {
  const to = internationalPhone(inv.phone);
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(invitationMessage(inv, link))}` : null;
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

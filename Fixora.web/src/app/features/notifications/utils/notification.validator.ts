import type { InboxNotification } from '../models/notification.model';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TITLE = 120;
const MAX_BODY = 500;

export class NotificationResponseError extends Error {
  constructor(message = 'Invalid notification response.') {
    super(message);
    this.name = 'NotificationResponseError';
  }
}

function text(value: unknown, max: number, required: boolean): string {
  if (typeof value !== 'string') {
    if (required) throw new NotificationResponseError();
    return '';
  }
  const trimmed = value.trim();
  if (required && trimmed.length === 0) throw new NotificationResponseError();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function guidOrNull(value: unknown): string | null {
  return typeof value === 'string' && GUID.test(value) ? value : null;
}

/** Validates one notification; throws on anything that is not a well-formed DTO. */
export function validateNotification(raw: unknown): InboxNotification {
  if (raw === null || typeof raw !== 'object') throw new NotificationResponseError();
  const r = raw as Record<string, unknown>;
  const id = r['id'];
  if (typeof id !== 'string' || !GUID.test(id)) throw new NotificationResponseError();
  if (typeof r['read'] !== 'boolean') throw new NotificationResponseError();
  const createdAt = r['createdAt'];
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
    throw new NotificationResponseError();
  }
  return {
    id,
    type: text(r['type'], 60, true),
    title: text(r['title'], MAX_TITLE, true),
    body: text(r['body'], MAX_BODY, false),
    entityType: typeof r['entityType'] === 'string' ? text(r['entityType'], 60, false) : null,
    entityId: guidOrNull(r['entityId']),
    jobId: guidOrNull(r['jobId']),
    read: r['read'],
    createdAt,
  };
}

export function validateNotificationList(raw: unknown): readonly InboxNotification[] {
  if (!Array.isArray(raw)) throw new NotificationResponseError();
  return raw.map(validateNotification);
}

export function validateUnreadCount(raw: unknown): number {
  const count = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>)['count'] : undefined;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
    throw new NotificationResponseError();
  }
  return count;
}

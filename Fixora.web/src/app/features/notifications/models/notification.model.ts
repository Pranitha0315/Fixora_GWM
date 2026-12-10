/**
 * Backend `NotificationDto` (Fixora.Shared.Contracts/Realtime.cs) as exposed by
 * `GET /api/v1/notifications` and the SignalR `notification` event.
 * `data` is deliberately not kept: it is never rendered.
 */
export interface InboxNotification {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly entityType: string | null;
  readonly entityId: string | null;
  readonly jobId: string | null;
  readonly read: boolean;
  readonly createdAt: string;
}

export const NOTIFICATION_REALTIME_EVENT = 'notification';
export const NOTIFICATIONS_API = 'api/v1/notifications';
export const INBOX_PAGE_SIZE = 50;

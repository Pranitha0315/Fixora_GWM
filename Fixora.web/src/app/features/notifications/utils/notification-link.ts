import type { ToastLink } from '../../../shared/models/notification.models';
import type { InboxNotification } from '../models/notification.model';

/**
 * Where a notification takes the manager when clicked: the booking itself, the job card,
 * the FixProof item, the invoice list or the SOS board. null when there is nothing to open.
 */
export function notificationLink(
  n: Pick<InboxNotification, 'entityType' | 'entityId' | 'jobId'>,
): ToastLink | null {
  const type = (n.entityType ?? '').toLowerCase();
  const id = n.entityId;
  switch (type) {
    case 'booking':
    case 'appointment':
      return id
        ? { label: 'Open booking', commands: ['/bookings'], queryParams: { open: id } }
        : { label: 'Open bookings', commands: ['/bookings'] };
    case 'proposal':
      return id
        ? { label: 'Open in FixProof', commands: ['/job-cards/fixproof'], queryParams: { proposalId: id } }
        : { label: 'Open FixProof', commands: ['/job-cards/fixproof'] };
    case 'changerequest':
      return id
        ? { label: 'Open change request', commands: ['/job-cards/fixproof'], queryParams: { changeRequestId: id } }
        : { label: 'Open FixProof', commands: ['/job-cards/fixproof'] };
    case 'sos':
      return { label: 'Open SOS', commands: ['/sos'] };
    case 'invoice':
      return { label: 'Open billing', commands: ['/billing'] };
    case 'part':
      return { label: 'Open inventory', commands: ['/inventory'] };
    case 'job':
      return id ? { label: 'Open job card', commands: ['/job-cards', id] } : null;
    default:
      return n.jobId ? { label: 'Open job card', commands: ['/job-cards', n.jobId] } : null;
  }
}

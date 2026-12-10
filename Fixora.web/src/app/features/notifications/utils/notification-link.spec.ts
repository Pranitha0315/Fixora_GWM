import { notificationLink } from './notification-link';

const ID = '11111111-1111-4111-8111-111111111111';
const JOB = '22222222-2222-4222-8222-222222222222';

describe('notificationLink', () => {
  it('NL-01 opens the exact booking for a booking request', () => {
    expect(notificationLink({ entityType: 'booking', entityId: ID, jobId: null })).toEqual({
      label: 'Open booking',
      commands: ['/bookings'],
      queryParams: { open: ID },
    });
  });

  it('NL-02 opens the proposal in FixProof', () => {
    expect(notificationLink({ entityType: 'proposal', entityId: ID, jobId: JOB })?.queryParams).toEqual({ proposalId: ID });
  });

  it('NL-03 opens SOS, billing and inventory boards', () => {
    expect(notificationLink({ entityType: 'sos', entityId: ID, jobId: null })?.commands).toEqual(['/sos']);
    expect(notificationLink({ entityType: 'invoice', entityId: ID, jobId: JOB })?.commands).toEqual(['/billing']);
    expect(notificationLink({ entityType: 'part', entityId: ID, jobId: null })?.commands).toEqual(['/inventory']);
  });

  it('NL-04 falls back to the job card, or nothing', () => {
    expect(notificationLink({ entityType: 'job', entityId: JOB, jobId: JOB })?.commands).toEqual(['/job-cards', JOB]);
    expect(notificationLink({ entityType: 'other', entityId: null, jobId: JOB })?.commands).toEqual(['/job-cards', JOB]);
    expect(notificationLink({ entityType: 'control', entityId: ID, jobId: null })).toBeNull();
  });
});

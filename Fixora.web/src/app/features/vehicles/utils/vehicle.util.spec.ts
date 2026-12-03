import type { JobDetailDto, JobSummaryDto } from '../../job-cards/models/job-card.model';
import { JOB_CARDS_LIST_LIMIT } from '../../job-cards/models/job-card.model';

import {
  aggregateVehicles,
  buildServiceHistory,
  isBoundedJobList,
  isVehicleId,
  toEvidenceJobView,
} from './vehicle.util';

const VEHICLE_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_VEHICLE = '33333333-3333-4333-8333-333333333333';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const JOB_A = '11111111-1111-4111-8111-111111111111';
const JOB_B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function job(
  id: string,
  overrides: Partial<JobSummaryDto> = {},
): JobSummaryDto {
  return {
    id,
    number: 'JC-1',
    customerId: CUSTOMER_ID,
    customerName: 'Kavitha',
    vehicleId: VEHICLE_ID,
    vehicleLabel: 'Suzuki Wagon R (NP CAB-4521)',
    mechanicId: null,
    mechanicName: null,
    bayId: null,
    bayName: null,
    status: 'Inspecting',
    priority: 1,
    queuePosition: 1,
    etaAt: null,
    estimatedMinutes: 60,
    elapsedMinutes: 0,
    createdAt: '2026-11-01T08:00:00Z',
    startedAt: null,
    completedAt: null,
    complaint: 'Brake squeal',
    managerNote: null,
    ...overrides,
  };
}

describe('vehicle projection', () => {
  it('accepts only non-empty vehicle identifiers', () => {
    expect(isVehicleId(VEHICLE_ID)).toBe(true);
    expect(isVehicleId('not-a-vehicle')).toBe(false);
    expect(isVehicleId('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(isVehicleId(null)).toBe(false);
  });

  it('aggregates jobs by vehicle and keeps the latest activity', () => {
    const vehicles = aggregateVehicles([
      job(JOB_A, { number: 'JC-1', createdAt: '2026-11-01T08:00:00Z' }),
      job(JOB_B, {
        number: 'JC-2',
        createdAt: '2026-11-02T08:00:00Z',
        status: 'Completed',
        completedAt: '2026-11-03T08:00:00Z',
        complaint: 'Service done',
      }),
      job('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', {
        vehicleId: OTHER_VEHICLE,
        vehicleLabel: 'Toyota Axio (NP KX-2210)',
        customerName: 'Arun',
        customerId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      }),
    ]);

    expect(vehicles).toHaveLength(2);
    expect(vehicles[0].vehicleId).toBe(VEHICLE_ID);
    expect(vehicles[0].latestJobNumber).toBe('JC-2');
    expect(vehicles[0].jobCount).toBe(2);
    expect(vehicles[0].activeJobCount).toBe(1);
    expect(vehicles[0].labelConsistent).toBe(true);
    expect(vehicles[1].vehicleLabel).toContain('Toyota');
  });

  it('flags inconsistent labels and ignores an empty vehicle id', () => {
    const vehicles = aggregateVehicles([
      job(JOB_A, { vehicleLabel: 'Label A' }),
      job(JOB_B, { vehicleLabel: 'Label B', createdAt: '2026-11-05T08:00:00Z' }),
      job('dddddddd-dddd-4ddd-8ddd-dddddddddddd', {
        vehicleId: '00000000-0000-0000-0000-000000000000',
      }),
    ]);

    expect(vehicles).toHaveLength(1);
    expect(vehicles[0].labelConsistent).toBe(false);
    expect(vehicles[0].vehicleLabel).toBe('Label B');
  });

  it('orders service history newest first and does not attach another vehicle', () => {
    const history = buildServiceHistory(
      [
        job(JOB_A, { number: 'JC-1', createdAt: '2026-11-01T08:00:00Z' }),
        job(JOB_B, {
          number: 'JC-2',
          createdAt: '2026-11-01T08:00:00Z',
          startedAt: '2026-11-04T08:00:00Z',
          status: 'InProgress',
        }),
        job('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', {
          vehicleId: OTHER_VEHICLE,
          number: 'JC-9',
        }),
      ],
      VEHICLE_ID.toUpperCase(),
    );

    expect(history.map(entry => entry.jobNumber)).toEqual(['JC-2', 'JC-1']);
    expect(history[0].serviceDateSource).toBe('startedAt');
    expect(history[1].serviceDateSource).toBe('createdAt');
    expect(history[0].statusKnown).toBe(true);
    expect(history.every(entry => entry.vehicleId === VEHICLE_ID)).toBe(true);
  });

  it('counts a repeated job id once and keeps the newer row', () => {
    const vehicles = aggregateVehicles([
      job(JOB_A, {
        number: 'JC-OLD',
        createdAt: '2026-11-01T08:00:00Z',
        complaint: 'Old copy',
      }),
      job(JOB_A, {
        number: 'JC-NEW',
        createdAt: '2026-11-06T08:00:00Z',
        complaint: 'Newer copy',
      }),
    ]);
    const history = buildServiceHistory(
      [
        job(JOB_A, { number: 'JC-OLD', createdAt: '2026-11-01T08:00:00Z' }),
        job(JOB_A, { number: 'JC-NEW', createdAt: '2026-11-06T08:00:00Z' }),
        job(JOB_B, { vehicleId: null as unknown as string }),
      ],
      VEHICLE_ID,
    );

    expect(vehicles).toHaveLength(1);
    expect(vehicles[0].jobCount).toBe(1);
    expect(vehicles[0].latestJobNumber).toBe('JC-NEW');
    expect(history.map(entry => entry.jobNumber)).toEqual(['JC-NEW']);
  });

  it('returns no history for an invalid vehicle id', () => {
    expect(buildServiceHistory([job(JOB_A)], 'bad-id')).toEqual([]);
  });

  it('marks the job-list cap without claiming a full inventory', () => {
    expect(isBoundedJobList(JOB_CARDS_LIST_LIMIT)).toBe(true);
    expect(isBoundedJobList(JOB_CARDS_LIST_LIMIT - 1)).toBe(false);
  });

  it('drops signed media URLs from evidence metadata', () => {
    const signed =
      'https://api.fixora.test/api/v1/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg?exp=1800000000&sig=' +
      'ab'.repeat(32);
    const detail: JobDetailDto = {
      job: job(JOB_A),
      timeline: [],
      issues: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          component: 'Brakes',
          findingEn: 'Pads worn',
          findingTa: 'பேடுகள் தேய்ந்துள்ளன',
          recommendationEn: 'Replace',
          recommendationTa: 'மாற்றவும்',
          severity: 'Urgent',
          mediaUrls: [signed],
          reportVersion: 2,
          confirmedAt: '2026-11-27T08:30:00Z',
        },
      ],
      proposals: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          jobCardId: JOB_A,
          jobNumber: 'JC-1',
          vehicleLabel: 'Suzuki Wagon R (NP CAB-4521)',
          customerName: 'Kavitha',
          status: 'PendingManagerReview',
          mechanicId: '55555555-5555-4555-8555-555555555555',
          mechanicName: null,
          mechanicNote: null,
          managerNote: null,
          customerNote: null,
          submittedAt: '2026-11-27T08:40:00Z',
          publishedAt: null,
          respondedAt: null,
          releasedAt: null,
          total: 4200,
          approvedTotal: 0,
          items: [],
          audit: [],
        },
      ],
      changeRequests: [],
      invoice: {
        id: '99999999-9999-4999-8999-999999999999',
        number: 'INV-1',
        jobCardId: JOB_A,
        customerId: CUSTOMER_ID,
        subtotal: 4200,
        tax: 0,
        loyaltyDiscount: 0,
        total: 4200,
        status: 'Unpaid',
        paymentMethod: null,
        issuedAt: '2026-11-27T12:00:00Z',
        paidAt: null,
        lines: [],
      },
      queue: {
        jobId: JOB_A,
        position: 1,
        etaAt: null,
        status: 'Inspecting',
        indicative: true,
      },
    };

    const view = toEvidenceJobView(detail);
    const serialized = JSON.stringify(view);

    expect(view.findings[0].attachmentCount).toBe(1);
    expect(view.findings[0].mediaPreviewDisabled).toBe(true);
    expect(view.findings[0].findingTa).toContain('தேய்ந்துள்ளன');
    expect(view.proposals[0].totalFormatted).toBe('4200.00');
    expect(view.invoice?.number).toBe('INV-1');
    expect(serialized).not.toContain('sig=');
    expect(serialized).not.toContain('/api/v1/media');
    expect(serialized).not.toContain('mediaUrls');
  });

  it('marks unknown job and severity values instead of inventing them', () => {
    const history = buildServiceHistory(
      [job(JOB_A, { status: 'Mystery' })],
      VEHICLE_ID,
    );
    const view = toEvidenceJobView({
      job: job(JOB_A, { status: 'Mystery' }),
      timeline: [],
      issues: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          component: 'Brakes',
          findingEn: 'Check',
          findingTa: '',
          recommendationEn: 'Check',
          recommendationTa: '',
          severity: 'Catastrophic',
          mediaUrls: [],
          reportVersion: 1,
          confirmedAt: '2026-11-27T08:30:00Z',
        },
      ],
      proposals: [],
      changeRequests: [],
      invoice: null,
      queue: {
        jobId: JOB_A,
        position: 1,
        etaAt: null,
        status: 'Mystery',
        indicative: true,
      },
    });

    expect(history[0].statusKnown).toBe(false);
    expect(view.findings[0].severityKnown).toBe(false);
    expect(view.invoice).toBeNull();
  });
});

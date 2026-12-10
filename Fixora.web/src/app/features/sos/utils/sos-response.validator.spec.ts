import { describe, expect, it } from 'vitest';

import { rawSos, SOS_A, SOS_B } from '../testing/sos.fixtures';
import {
  SosResponseError,
  validateSosListResponse,
  validateSosResponse,
} from './sos-response.validator';

const okHistory = { status: 'Received', actorRole: 'Manager', at: '2026-11-28T10:00:00', note: null };

describe('SOS response validator', () => {
  it('accepts a valid record with nullable fields', () => {
    const result = validateSosResponse(rawSos());
    expect(result.id).toBe(SOS_A);
    expect(result.vehicleId).toBeNull();
    expect(result.note).toBeNull();
    expect(result.assignedMechanicId).toBeNull();
    expect(result.driveSenseContext).toBeNull();
  });

  it('accepts null coordinates (both) as the DTO allows', () => {
    const result = validateSosResponse(rawSos({ lat: null, lng: null }));
    expect(result.lat).toBeNull();
    expect(result.lng).toBeNull();
  });

  it.each([
    ['non-guid id', { id: 'nope' }],
    ['nil guid id', { id: '00000000-0000-0000-0000-000000000000' }],
    ['non-guid customer', { customerId: '123' }],
    ['non-guid vehicle id', { vehicleId: 'x' }],
    ['unsupported status', { status: 'Unknown' }],
    ['lowercase status', { status: 'received' }],
    ['latitude out of range', { lat: 91 }],
    ['longitude out of range', { lng: -181 }],
    ['NaN latitude', { lat: Number.NaN }],
    ['Infinity longitude', { lng: Number.POSITIVE_INFINITY }],
    ['string coordinate', { lat: '6.9' }],
    ['only one coordinate null', { lat: null }],
    ['invalid timestamp', { receivedAt: 'yesterday' }],
    ['impossible date', { receivedAt: '2026-13-45T10:00:00' }],
    ['missing timestamp', { receivedAt: null }],
    ['empty category', { category: '  ' }],
    ['numeric customer name', { customerName: 5 }],
    ['non-string note', { note: 4 }],
    ['non-guid mechanic', { assignedMechanicId: 'm' }],
    ['non-array history', { history: {} }],
    ['bad history status', { history: [{ ...okHistory, status: 'X' }] }],
    ['bad history timestamp', { history: [{ ...okHistory, at: 'bad' }] }],
    ['empty history actor', { history: [{ ...okHistory, actorRole: '' }] }],
    ['history entry not object', { history: [null] }],
  ])('rejects %s', (_name, override) => {
    expect(() => validateSosResponse(rawSos(override))).toThrow(SosResponseError);
  });

  it.each([null, undefined, 'x', 4, [], [rawSos()]])(
    'rejects non-object root %#',
    (value) => {
      expect(() => validateSosResponse(value)).toThrow(SosResponseError);
    },
  );

  it('accepts zoned timestamps', () => {
    expect(() =>
      validateSosResponse(rawSos({ receivedAt: '2026-11-28T10:00:00Z' })),
    ).not.toThrow();
    expect(() =>
      validateSosResponse(rawSos({ receivedAt: '2026-11-28T10:00:00.1234567+05:30' })),
    ).not.toThrow();
  });

  describe('list', () => {
    it('accepts an empty array', () => {
      expect(validateSosListResponse([])).toEqual([]);
    });

    it('rejects non-array bodies', () => {
      expect(() => validateSosListResponse({})).toThrow(SosResponseError);
      expect(() => validateSosListResponse(null)).toThrow(SosResponseError);
    });

    it('rejects duplicate ids regardless of case', () => {
      expect(() =>
        validateSosListResponse([rawSos(), rawSos({ id: SOS_A.toUpperCase() })]),
      ).toThrow(/duplicate/);
    });

    it('rejects malformed items and reports the index', () => {
      expect(() =>
        validateSosListResponse([rawSos(), rawSos({ id: SOS_B, status: 'Bad' })]),
      ).toThrow(/\[1\]/);
    });

    it('rejects more than the documented 100 records', () => {
      const items = Array.from({ length: 101 }, (_, i) =>
        rawSos({ id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}` }),
      );
      expect(() => validateSosListResponse(items)).toThrow(SosResponseError);
    });

    it('accepts exactly 100 records', () => {
      const items = Array.from({ length: 100 }, (_, i) =>
        rawSos({ id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}` }),
      );
      expect(validateSosListResponse(items)).toHaveLength(100);
    });
  });
});

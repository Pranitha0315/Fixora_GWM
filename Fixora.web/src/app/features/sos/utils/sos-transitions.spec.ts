import { describe, expect, it } from 'vitest';

import { SOS_STATUSES } from '../models/sos.model';
import {
  canAcknowledge,
  canDispatch,
  genericStatusTargets,
  isSosTransitionAllowed,
  isTerminalSosStatus,
} from './sos-transitions';
import {
  formatSosCoordinates,
  parseSosTimestamp,
  sosStatusTone,
} from './sos-format';

describe('SOS transitions', () => {
  it('matches the backend transition table', () => {
    const expected = {
      Received: ['Acknowledged', 'Dispatched', 'Cancelled'],
      Acknowledged: ['Dispatched', 'Resolved', 'Cancelled'],
      Dispatched: ['OnSite', 'Resolved', 'Cancelled'],
      OnSite: ['Resolved'],
      Resolved: [],
      Cancelled: [],
    } as const;
    for (const from of SOS_STATUSES) {
      for (const to of SOS_STATUSES) {
        expect(isSosTransitionAllowed(from, to)).toBe(
          (expected[from] as readonly string[]).includes(to),
        );
      }
    }
  });

  it('allows acknowledge only from Received and dispatch only before dispatch', () => {
    expect(SOS_STATUSES.filter(canAcknowledge)).toEqual(['Received']);
    expect(SOS_STATUSES.filter(canDispatch)).toEqual(['Received', 'Acknowledged']);
  });

  it('never offers Acknowledged or Dispatched through the generic status endpoint', () => {
    for (const from of SOS_STATUSES) {
      const targets = genericStatusTargets(from);
      expect(targets).not.toContain('Acknowledged');
      expect(targets).not.toContain('Dispatched');
      expect(targets).not.toContain('Received');
    }
    expect(genericStatusTargets('Dispatched')).toEqual(['OnSite', 'Resolved', 'Cancelled']);
    expect(genericStatusTargets('OnSite')).toEqual(['Resolved']);
  });

  it('treats Resolved and Cancelled as terminal with no actions', () => {
    for (const status of ['Resolved', 'Cancelled'] as const) {
      expect(isTerminalSosStatus(status)).toBe(true);
      expect(genericStatusTargets(status)).toEqual([]);
      expect(canAcknowledge(status)).toBe(false);
      expect(canDispatch(status)).toBe(false);
    }
    expect(isTerminalSosStatus('OnSite')).toBe(false);
  });
});

describe('SOS formatting', () => {
  it('treats zone-less timestamps as UTC', () => {
    expect(parseSosTimestamp('2026-11-28T10:00:00')).toBe(Date.UTC(2026, 10, 28, 10));
    expect(parseSosTimestamp('2026-11-28T10:00:00Z')).toBe(Date.UTC(2026, 10, 28, 10));
    expect(parseSosTimestamp('2026-11-28T15:30:00+05:30')).toBe(Date.UTC(2026, 10, 28, 10));
  });

  it('formats coordinates or returns null when redacted', () => {
    expect(formatSosCoordinates(6.9271, 79.8612)).toBe('6.92710, 79.86120');
    expect(formatSosCoordinates(null, null)).toBeNull();
  });

  it('maps every status to a tone', () => {
    for (const status of SOS_STATUSES) {
      expect(sosStatusTone(status)).toBeTruthy();
    }
  });
});

/**
 * Monetary helpers. The backend sends decimals as JSON numbers and never a
 * currency code; the backend's own messages use rupees ("Rs"). Aggregation
 * is done in integer hundredths to avoid floating-point drift.
 */
export function toMinorUnits(amount: number): number {
  return Math.round(amount * 100);
}

export function fromMinorUnits(minor: number): number {
  return minor / 100;
}

export function sumAmounts(amounts: readonly number[]): number {
  return fromMinorUnits(
    amounts.reduce((total, amount) => total + toMinorUnits(amount), 0),
  );
}

export function formatRupees(amount: number): string {
  return `Rs ${new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

const HAS_ZONE = /(Z|[+-]\d{2}:\d{2})$/;

/** Backend DateTimes are UTC; zone-less values are interpreted as UTC. */
export function parseUtcTimestamp(value: string): number {
  return Date.parse(HAS_ZONE.test(value) ? value : `${value}Z`);
}

export function formatTimestamp(value: string | null): string {
  if (value === null) {
    return 'Not available';
  }
  const ms = parseUtcTimestamp(value);
  return Number.isFinite(ms)
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(ms))
    : 'Unknown time';
}

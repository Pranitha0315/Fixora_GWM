import { describe, expect, it } from 'vitest';

import { INV_A, INV_B, rawInvoice } from '../testing/billing.fixtures';
import {
  InvoiceResponseError,
  validateInvoiceListResponse,
  validateInvoiceResponse,
} from './invoice-response.validator';
import { formatRupees, parseUtcTimestamp, sumAmounts, toMinorUnits } from './money';

describe('invoice validator', () => {
  it('accepts valid invoices including zero amounts, empty lines and nil customer', () => {
    const inv = validateInvoiceResponse(
      rawInvoice({ total: 0, subtotal: 0, tax: 0, lines: [], customerId: '00000000-0000-0000-0000-000000000000' }),
    );
    expect(inv.total).toBe(0);
    expect(inv.lines).toEqual([]);
  });

  it('accepts paid invoices with payment fields', () => {
    const inv = validateInvoiceResponse(
      rawInvoice({ status: 'Paid', paymentMethod: 'Cash', paidAt: '2026-11-28T11:00:00Z' }),
    );
    expect(inv.status).toBe('Paid');
  });

  it.each([
    ['bad id', { id: 'x' }],
    ['nil id', { id: '00000000-0000-0000-0000-000000000000' }],
    ['bad job', { jobCardId: 'x' }],
    ['unknown status', { status: 'Overdue' }],
    ['negative total', { total: -1 }],
    ['NaN subtotal', { subtotal: Number.NaN }],
    ['string tax', { tax: '9' }],
    ['Infinity discount', { loyaltyDiscount: Infinity }],
    ['blank number', { number: ' ' }],
    ['bad issuedAt', { issuedAt: 'today' }],
    ['bad paidAt', { paidAt: 'x' }],
    ['numeric method', { paymentMethod: 5 }],
    ['lines not array', { lines: {} }],
    ['fractional qty', { lines: [{ description: 'a', qty: 1.5, unitPrice: 1, amount: 1 }] }],
    ['negative line amount', { lines: [{ description: 'a', qty: 1, unitPrice: 1, amount: -1 }] }],
    ['line not object', { lines: [null] }],
  ])('rejects %s', (_n, o) => {
    expect(() => validateInvoiceResponse(rawInvoice(o))).toThrow(InvoiceResponseError);
  });

  it('rejects non-object roots', () => {
    for (const v of [null, 1, 'x', [], undefined]) {
      expect(() => validateInvoiceResponse(v)).toThrow(InvoiceResponseError);
    }
  });

  it('validates lists: empty ok, non-array, duplicates, limit', () => {
    expect(validateInvoiceListResponse([])).toEqual([]);
    expect(() => validateInvoiceListResponse({})).toThrow(InvoiceResponseError);
    expect(() => validateInvoiceListResponse([rawInvoice(), rawInvoice({ number: 'INV-2' })])).toThrow(/duplicate/);
    expect(() => validateInvoiceListResponse([rawInvoice(), rawInvoice({ id: INV_B })])).toThrow(/duplicate/);
    expect(() => validateInvoiceListResponse([rawInvoice(), rawInvoice({ id: INV_B, number: 'INV-2', status: 'x' })])).toThrow(/\[1\]/);
    const many = Array.from({ length: 201 }, (_, i) =>
      rawInvoice({ id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`, number: `N${i}` }),
    );
    expect(() => validateInvoiceListResponse(many)).toThrow(InvoiceResponseError);
    expect(validateInvoiceListResponse(many.slice(0, 200))).toHaveLength(200);
    expect(INV_A).toBeTruthy();
  });
});

describe('money helpers', () => {
  it('sums in minor units without float drift', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumAmounts([0.1, 0.2])).toBe(0.3);
    expect(sumAmounts([1090.5, 0.05, 19.95])).toBe(1110.5);
    expect(sumAmounts([])).toBe(0);
    expect(toMinorUnits(1.005 * 1)).toBeTypeOf('number');
  });

  it('formats rupees with two decimals', () => {
    expect(formatRupees(1090.5)).toBe('Rs 1,090.50');
    expect(formatRupees(0)).toBe('Rs 0.00');
  });

  it('treats zone-less timestamps as UTC', () => {
    expect(parseUtcTimestamp('2026-11-28T10:00:00')).toBe(Date.UTC(2026, 10, 28, 10));
    expect(parseUtcTimestamp('2026-11-28T10:00:00+05:30')).toBe(Date.UTC(2026, 10, 28, 4, 30));
  });
});

import { INVOICE_LIST_LIMIT, INVOICE_STATUSES } from '../models/invoice.model';
import type { Invoice, InvoiceLine, InvoiceStatus } from '../models/invoice.model';

export class InvoiceResponseError extends Error {
  constructor(readonly field: string) {
    super(`Invalid invoice response: ${field}`);
    this.name = 'InvoiceResponseError';
  }
}

const GUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_GUID = '00000000-0000-0000-0000-000000000000';
const ISO_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function guid(value: unknown, field: string, allowNil = false): string {
  if (
    typeof value !== 'string' ||
    !GUID_PATTERN.test(value) ||
    (!allowNil && value === NIL_GUID)
  ) {
    throw new InvoiceResponseError(field);
  }
  return value;
}

function text(value: unknown, field: string, nonEmpty = false): string {
  if (typeof value !== 'string' || (nonEmpty && value.trim() === '')) {
    throw new InvoiceResponseError(field);
  }
  return value;
}

function money(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new InvoiceResponseError(field);
  }
  return value;
}

function timestamp(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !ISO_TIMESTAMP.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new InvoiceResponseError(field);
  }
  return value;
}

function status(value: unknown): InvoiceStatus {
  if (
    typeof value !== 'string' ||
    !(INVOICE_STATUSES as readonly string[]).includes(value)
  ) {
    throw new InvoiceResponseError('status');
  }
  return value as InvoiceStatus;
}

function line(value: unknown, index: number): InvoiceLine {
  const path = `lines[${index}]`;
  if (!isRecord(value)) {
    throw new InvoiceResponseError(path);
  }
  const qty = value['qty'];
  if (typeof qty !== 'number' || !Number.isSafeInteger(qty) || qty < 0) {
    throw new InvoiceResponseError(`${path}.qty`);
  }
  return {
    description: text(value['description'], `${path}.description`),
    qty,
    unitPrice: money(value['unitPrice'], `${path}.unitPrice`),
    amount: money(value['amount'], `${path}.amount`),
  };
}

export function validateInvoiceResponse(data: unknown): Invoice {
  if (!isRecord(data)) {
    throw new InvoiceResponseError('root');
  }
  const lines = data['lines'];
  if (!Array.isArray(lines)) {
    throw new InvoiceResponseError('lines');
  }
  const paymentMethod = data['paymentMethod'];
  if (paymentMethod !== null && typeof paymentMethod !== 'string') {
    throw new InvoiceResponseError('paymentMethod');
  }
  const paymentReference = data['paymentReference'];
  const paidAt = data['paidAt'];
  const invoiceStatus = status(data['status']);

  return {
    id: guid(data['id'], 'id'),
    number: text(data['number'], 'number', true),
    jobCardId: guid(data['jobCardId'], 'jobCardId'),
    // Backend allows Guid.Empty for walk-in jobs.
    customerId: guid(data['customerId'], 'customerId', true),
    subtotal: money(data['subtotal'], 'subtotal'),
    tax: money(data['tax'], 'tax'),
    loyaltyDiscount: money(data['loyaltyDiscount'], 'loyaltyDiscount'),
    total: money(data['total'], 'total'),
    status: invoiceStatus,
    paymentMethod,
    paymentReference: typeof paymentReference === 'string' ? paymentReference : null,
    issuedAt: timestamp(data['issuedAt'], 'issuedAt'),
    paidAt: paidAt === null ? null : timestamp(paidAt, 'paidAt'),
    lines: lines.map(line),
  };
}

export function validateInvoiceListResponse(
  data: unknown,
): readonly Invoice[] {
  if (!Array.isArray(data)) {
    throw new InvoiceResponseError('root');
  }
  if (data.length > INVOICE_LIST_LIMIT) {
    throw new InvoiceResponseError('length');
  }
  const seenIds = new Set<string>();
  const seenNumbers = new Set<string>();
  return data.map((item, index) => {
    let invoice: Invoice;
    try {
      invoice = validateInvoiceResponse(item);
    } catch (error) {
      throw new InvoiceResponseError(
        `[${index}].${error instanceof InvoiceResponseError ? error.field : 'item'}`,
      );
    }
    const id = invoice.id.toLowerCase();
    if (seenIds.has(id) || seenNumbers.has(invoice.number)) {
      throw new InvoiceResponseError(`[${index}] duplicate`);
    }
    seenIds.add(id);
    seenNumbers.add(invoice.number);
    return invoice;
  });
}

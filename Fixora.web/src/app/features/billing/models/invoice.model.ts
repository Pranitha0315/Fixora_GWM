/**
 * Day11 billing contracts, mirrored from the verified backend sources:
 * - `Fixora.Manager.Api/Controllers/ManagerControllers.cs` (`BillingController`, `Policies.Staff`)
 * - `Fixora.Manager.Contracts/WorkshopDtos.cs` (`InvoiceDto`, `InvoiceLineDto`)
 * - `Fixora.Manager.Application/Billing/BillingService.cs` (`RecordPaymentRequest`)
 * - `Fixora.Manager.Domain/Billing.cs` (`InvoiceStatus`, `Invoice.RecordPayment`)
 */

export const INVOICE_STATUSES = ['Unpaid', 'Paid'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Only methods accepted by `Invoice.RecordPayment`. */
export const PAYMENT_METHODS = ['Cash', 'BankTransfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  Cash: 'Cash',
  BankTransfer: 'Bank transfer',
};

/** How a paid invoice's method reads on screen. */
export function paymentMethodText(invoice: Pick<Invoice, 'paymentMethod' | 'paymentReference'>): string {
  const method = invoice.paymentMethod;
  if (!method) {
    return 'Method not recorded';
  }
  if (method === 'Card') {
    return invoice.paymentReference ? `Card in app · ${invoice.paymentReference}` : 'Card in app';
  }
  return (PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
}

export interface InvoiceLine {
  readonly description: string;
  readonly qty: number;
  readonly unitPrice: number;
  readonly amount: number;
}

export interface Invoice {
  readonly id: string;
  readonly number: string;
  readonly jobCardId: string;
  readonly customerId: string;
  readonly subtotal: number;
  readonly tax: number;
  readonly loyaltyDiscount: number;
  readonly total: number;
  readonly status: InvoiceStatus;
  /** Backend stores any string; only Cash / BankTransfer can be written. */
  readonly paymentMethod: string | null;
  /** e.g. "Visa •••• 4242 (test mode)" when the customer paid in the app. */
  readonly paymentReference?: string | null;
  readonly issuedAt: string;
  readonly paidAt: string | null;
  readonly lines: readonly InvoiceLine[];
}

/** POST body of `invoices/{id}/payments`. There is no amount field. */
export interface RecordPaymentRequest {
  readonly method: PaymentMethod;
  readonly reference: string | null;
}

/** GET invoices returns at most 200 rows (`Take(200)`), newest first. */
export const INVOICE_LIST_LIMIT = 200;

/**
 * BACKEND BLOCKER (Day11): payment recording stays restricted. See
 * FINANCIAL-SAFETY-REVIEW.md: no concurrency token on Invoice (concurrent
 * requests overwrite method/reference/recorder and duplicate customer
 * notifications), no reference rules or length limit, no amount or
 * partial-payment support, no reversal endpoint and no audit trail.
 */
export const PAYMENT_EXECUTION_ENABLED: boolean = false;

export const PAYMENT_BLOCKER_MESSAGE =
  'Payment recording is restricted: the backend records a full payment with no amount check, no concurrency protection against simultaneous submissions, no reference rules and no way to reverse it. Record payments through the garage process until the backend adds these safeguards.';

import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import { PAYMENT_METHODS } from '../models/invoice.model';
import type {
  Invoice,
  InvoiceStatus,
  PaymentMethod,
  RecordPaymentRequest,
} from '../models/invoice.model';
import {
  InvoiceResponseError,
  validateInvoiceListResponse,
  validateInvoiceResponse,
} from '../utils/invoice-response.validator';

const BILLING_API = 'api/v1/manager/billing';

/**
 * Typed access to `BillingController` (`Policies.Staff`).
 * Only the verified read and payment endpoints are exposed. No retries;
 * unsubscribing cancels. Invoice creation (`jobs/{id}/invoice`) is outside
 * the Day11 scope and intentionally not wrapped.
 */
@Injectable({ providedIn: 'root' })
export class BillingApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  /** GET invoices[?status=Unpaid|Paid] — max 200, newest first. */
  getInvoices(status?: InvoiceStatus): Observable<readonly Invoice[]> {
    return defer(() =>
      this.http.get<unknown>(this.apiUrl.resolve(`${BILLING_API}/invoices`), {
        params:
          status === undefined
            ? new HttpParams()
            : new HttpParams().set('status', status),
      }),
    ).pipe(
      map(validateInvoiceListResponse),
      map((invoices) => {
        if (status !== undefined && invoices.some((i) => i.status !== status)) {
          throw new InvoiceResponseError('status filter');
        }
        return invoices;
      }),
    );
  }

  /**
   * POST invoices/{id}/payments { method, reference }.
   * Execution is gated by the state layer (PAYMENT_EXECUTION_ENABLED).
   */
  recordPayment(
    id: string,
    method: PaymentMethod,
    reference?: string | null,
  ): Observable<Invoice> {
    const body: RecordPaymentRequest = {
      method,
      reference: reference?.trim() ? reference.trim() : null,
    };
    return defer(() => {
      if (!(PAYMENT_METHODS as readonly string[]).includes(method)) {
        throw new InvoiceResponseError('method');
      }
      return this.http.post<unknown>(
        this.apiUrl.resolve(`${BILLING_API}/invoices/${encodeURIComponent(id)}/payments`),
        body,
      );
    }).pipe(
      map(validateInvoiceResponse),
      map((invoice) => {
        if (
          invoice.id.toLowerCase() !== id.toLowerCase() ||
          invoice.status !== 'Paid' ||
          invoice.paymentMethod !== method ||
          invoice.paidAt === null
        ) {
          throw new InvoiceResponseError('payment confirmation');
        }
        return invoice;
      }),
    );
  }
}

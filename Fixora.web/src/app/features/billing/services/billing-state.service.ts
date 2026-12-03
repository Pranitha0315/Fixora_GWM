import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { finalize } from 'rxjs';
import type { Subscription } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import {
  INVOICE_LIST_LIMIT,
  PAYMENT_BLOCKER_MESSAGE,
  PAYMENT_EXECUTION_ENABLED,
} from '../models/invoice.model';
import type {
  Invoice,
  InvoiceStatus,
  PaymentMethod,
} from '../models/invoice.model';
import { sumAmounts } from '../utils/money';
import { BillingApiService } from './billing-api.service';

export const PAYMENT_EXECUTION = new InjectionToken<boolean>(
  'FIXORA_PAYMENT_EXECUTION',
  { providedIn: 'root', factory: () => PAYMENT_EXECUTION_ENABLED },
);

export type InvoiceFilter = 'all' | InvoiceStatus;
export type BillingLoadError = 'failed' | 'restricted';
export type PaymentResult = 'started' | 'blocked' | 'restricted' | 'invalid';

export interface BillingNotice {
  readonly tone: 'success' | 'error' | 'warning' | 'info';
  readonly message: string;
}

export interface UnknownPayment {
  readonly invoiceId: string;
  readonly method: PaymentMethod;
  readonly checking: boolean;
}

const DEFINITE_STATUSES = new Set([400, 401, 403, 404, 409, 422, 429]);

/**
 * Route-scoped billing state. Session-bound, single in-flight payment,
 * no optimistic updates, no retries, unknown outcomes reconcile against the
 * authoritative invoice list, everything cleared on logout/replacement.
 */
@Injectable()
export class BillingStateService implements OnDestroy {
  private readonly api = inject(BillingApiService);
  private readonly sessionService = inject(SessionService);
  private readonly executionEnabled = inject(PAYMENT_EXECUTION);

  private boundSession: AuthSession | null = this.currentSession();
  private epoch = 0;
  private loadSeq = 0;
  private loadSub: Subscription | null = null;
  private paySub: Subscription | null = null;
  private reconcileSub: Subscription | null = null;
  private destroyed = false;

  readonly filter = signal<InvoiceFilter>('all');
  readonly invoices = signal<readonly Invoice[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly loadError = signal<BillingLoadError | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly search = signal('');
  readonly paying = signal<string | null>(null);
  readonly notice = signal<BillingNotice | null>(null);
  readonly unknownPayment = signal<UnknownPayment | null>(null);

  readonly paymentRestricted = !this.executionEnabled;
  readonly paymentBlocker = PAYMENT_BLOCKER_MESSAGE;

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id === null ? null : (this.invoices().find((i) => i.id === id) ?? null);
  });

  readonly visible = computed(() => {
    const term = this.search().trim().toLowerCase();
    return term === ''
      ? this.invoices()
      : this.invoices().filter((i) =>
          [i.number, i.status, i.paymentMethod ?? '', i.jobCardId].some((v) =>
            v.toLowerCase().includes(term),
          ),
        );
  });

  /** Unpaid invoices within the loaded list (the backend's "outstanding"). */
  readonly outstanding = computed(() =>
    this.invoices().filter((i) => i.status === 'Unpaid'),
  );
  readonly outstandingTotal = computed(() =>
    sumAmounts(this.outstanding().map((i) => i.total)),
  );
  /** The list is capped at 200; totals are partial when the cap is reached. */
  readonly possiblyTruncated = computed(
    () => this.invoices().length >= INVOICE_LIST_LIMIT,
  );

  constructor() {
    effect(() => {
      const session = this.sessionService.session();
      untracked(() => {
        if (this.boundSession === null) {
          if (session !== null && this.sessionService.isAuthenticated()) {
            this.boundSession = session;
          }
          return;
        }
        if (!this.isSessionValid()) {
          this.reset();
        }
      });
    });
  }

  private currentSession(): AuthSession | null {
    return this.sessionService.isAuthenticated()
      ? this.sessionService.session()
      : null;
  }

  isSessionValid(): boolean {
    return (
      !this.destroyed &&
      this.boundSession !== null &&
      this.sessionService.isAuthenticated() &&
      this.sessionService.session() === this.boundSession &&
      this.sessionService.hasAnyRole(MANAGER_PORTAL_ROLES)
    );
  }

  private isStale(epoch: number): boolean {
    return epoch !== this.epoch || !this.isSessionValid();
  }

  reset(): void {
    this.epoch += 1;
    this.loadSeq += 1;
    this.loadSub?.unsubscribe();
    this.paySub?.unsubscribe();
    this.reconcileSub?.unsubscribe();
    this.loadSub = this.paySub = this.reconcileSub = null;
    this.boundSession = null;
    this.invoices.set([]);
    this.loading.set(false);
    this.loaded.set(false);
    this.loadError.set(null);
    this.selectedId.set(null);
    this.search.set('');
    this.filter.set('all');
    this.paying.set(null);
    this.notice.set(null);
    this.unknownPayment.set(null);
  }

  ngOnDestroy(): void {
    this.reset();
    this.destroyed = true;
  }

  setFilter(filter: InvoiceFilter): void {
    if (filter === this.filter()) {
      return;
    }
    this.filter.set(filter);
    this.invoices.set([]);
    this.loaded.set(false);
    this.selectedId.set(null);
    this.load();
  }

  load(): void {
    if (!this.isSessionValid()) {
      this.reset();
      return;
    }
    const epoch = this.epoch;
    const seq = ++this.loadSeq;
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(null);
    const filter = this.filter();

    this.loadSub = this.api
      .getInvoices(filter === 'all' ? undefined : filter)
      .pipe(
        finalize(() => {
          if (seq === this.loadSeq && epoch === this.epoch) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: (items) => {
          if (this.isStale(epoch) || seq !== this.loadSeq) {
            return;
          }
          this.invoices.set(items);
          this.loaded.set(true);
        },
        error: (error: unknown) => {
          if (this.isStale(epoch) || seq !== this.loadSeq) {
            return;
          }
          if (error instanceof ApiError && error.status === 403) {
            this.invoices.set([]);
            this.loaded.set(false);
            this.loadError.set('restricted');
            return;
          }
          this.loadError.set('failed');
        },
      });
  }

  select(id: string | null): void {
    this.selectedId.set(id);
  }

  /** Records a full payment. Restricted unless explicitly enabled. */
  recordPayment(
    invoiceId: string,
    method: PaymentMethod,
    reference: string | null,
  ): PaymentResult {
    if (!this.executionEnabled) {
      this.notice.set({ tone: 'warning', message: PAYMENT_BLOCKER_MESSAGE });
      return 'restricted';
    }
    if (!this.isSessionValid()) {
      this.reset();
      return 'blocked';
    }
    if (this.paying() !== null || this.unknownPayment() !== null) {
      return 'blocked';
    }
    const invoice = this.invoices().find((i) => i.id === invoiceId);
    if (invoice === undefined || invoice.status !== 'Unpaid') {
      return 'invalid';
    }

    const epoch = this.epoch;
    this.paying.set(invoiceId);
    this.notice.set(null);
    this.paySub = this.api.recordPayment(invoiceId, method, reference).subscribe({
      next: (paid) => {
        if (this.isStale(epoch)) {
          return;
        }
        this.paying.set(null);
        this.invoices.update((items) =>
          items.map((i) => (i.id === paid.id ? paid : i)),
        );
        this.notice.set({ tone: 'success', message: 'The server confirmed the payment.' });
        this.load();
      },
      error: (error: unknown) => {
        if (this.isStale(epoch)) {
          return;
        }
        this.paying.set(null);
        if (error instanceof ApiError && DEFINITE_STATUSES.has(error.status)) {
          if (error.status === 403) {
            this.loadError.set('restricted');
          }
          this.notice.set({
            tone: 'error',
            message:
              error.status === 409
                ? 'The invoice is already paid or changed. No new payment was recorded.'
                : 'The server rejected the payment. Nothing was changed.',
          });
          this.load();
          return;
        }
        this.unknownPayment.set({ invoiceId, method, checking: false });
        this.notice.set({
          tone: 'warning',
          message:
            'The payment outcome is unknown. Checking the server record — do not submit again yet.',
        });
        this.checkUnknownPayment();
      },
    });
    return 'started';
  }

  /** Re-reads the authoritative invoice list to settle an unknown outcome. */
  checkUnknownPayment(): void {
    const unknown = this.unknownPayment();
    if (unknown === null || unknown.checking || !this.isSessionValid()) {
      return;
    }
    const epoch = this.epoch;
    this.unknownPayment.set({ ...unknown, checking: true });
    this.reconcileSub?.unsubscribe();
    this.reconcileSub = this.api.getInvoices().subscribe({
      next: (items) => {
        if (this.isStale(epoch) || this.unknownPayment() === null) {
          return;
        }
        const found = items.find((i) => i.id === unknown.invoiceId);
        if (found === undefined) {
          this.unknownPayment.set({ ...unknown, checking: false });
          this.notice.set({
            tone: 'warning',
            message:
              'The invoice is not in the latest 200 records, so the outcome is still unknown. Verify before taking any action.',
          });
          return;
        }
        this.unknownPayment.set(null);
        this.notice.set(
          found.status === 'Paid'
            ? { tone: 'success', message: 'The server record shows this invoice is paid.' }
            : {
                tone: 'info',
                message: 'The server record shows no payment, so it was not applied.',
              },
        );
        this.load();
      },
      error: () => {
        if (this.isStale(epoch)) {
          return;
        }
        this.unknownPayment.set({ ...unknown, checking: false });
        this.notice.set({
          tone: 'warning',
          message: 'The outcome is still unknown. Try checking again.',
        });
      },
    });
  }

  dismissUnknownPayment(): void {
    this.reconcileSub?.unsubscribe();
    this.reconcileSub = null;
    this.unknownPayment.set(null);
    this.notice.set(null);
    this.load();
  }

  dismissNotice(): void {
    this.notice.set(null);
  }
}

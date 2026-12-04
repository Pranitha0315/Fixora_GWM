import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';

import { Alert } from '../../../../shared/components/alert/alert';
import { Button } from '../../../../shared/components/button/button';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { Modal } from '../../../../shared/components/modal/modal';

import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  paymentMethodText,
} from '../../models/invoice.model';
import type { InvoiceFilter } from '../../services/billing-state.service';
import type { PaymentMethod } from '../../models/invoice.model';
import { BillingStateService } from '../../services/billing-state.service';
import { formatRupees, formatTimestamp, sumAmounts } from '../../utils/money';

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [Alert, Button, EmptyState, ErrorState, LoadingState, Modal],
  templateUrl: './billing.html',
  styleUrl: './billing.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Billing implements OnInit, OnDestroy {
  protected readonly state = inject(BillingStateService);

  protected readonly methods = PAYMENT_METHODS;
  protected readonly methodLabels = PAYMENT_METHOD_LABELS;
  protected readonly money = formatRupees;
  protected readonly time = formatTimestamp;
  protected readonly paymentText = paymentMethodText;

  protected readonly paymentOpen = signal(false);
  protected readonly method = signal<PaymentMethod | ''>('');
  protected readonly reference = signal('');

  protected readonly busy = computed(() => this.state.paying() !== null);
  protected readonly canSubmit = computed(
    () =>
      !this.state.paymentRestricted &&
      this.method() !== '' &&
      !this.busy() &&
      this.state.unknownPayment() === null,
  );

  /** Loaded-record totals only (the list is capped by the server). */
  protected readonly paidTotal = computed(() =>
    sumAmounts(this.state.invoices().filter((i) => i.status === 'Paid').map((i) => i.total)),
  );

  protected readonly pageSize = 10;
  protected readonly page = signal(1);
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.state.visible().length / this.pageSize)));
  protected readonly pageRows = computed(() => {
    const start = (Math.min(this.page(), this.pageCount()) - 1) * this.pageSize;
    return this.state.visible().slice(start, start + this.pageSize);
  });
  protected readonly pageStart = computed(() =>
    this.state.visible().length === 0 ? 0 : (Math.min(this.page(), this.pageCount()) - 1) * this.pageSize + 1,
  );
  protected readonly pageEnd = computed(() => this.pageStart() === 0 ? 0 : this.pageStart() + this.pageRows().length - 1);

  protected goTo(page: number): void {
    this.page.set(Math.min(this.pageCount(), Math.max(1, page)));
  }

  constructor() {
    effect(() => {
      if (this.paymentOpen() && this.state.selected() === null) {
        untracked(() => this.closePayment());
      }
    });
  }

  ngOnInit(): void {
    this.state.load();
  }

  ngOnDestroy(): void {
    this.state.reset();
  }

  protected readonly closeDetails = (): void => this.state.selectedId.set(null);

  protected setFilter(filter: InvoiceFilter): void {
    this.page.set(1);
    this.state.setFilter(filter);
  }

  protected onSearch(event: Event): void {
    this.page.set(1);
    this.state.search.set((event.target as HTMLInputElement).value);
  }

  protected onMethod(event: Event): void {
    this.method.set((event.target as HTMLSelectElement).value as PaymentMethod | '');
  }

  protected onReference(event: Event): void {
    this.reference.set((event.target as HTMLInputElement).value);
  }

  protected openPayment(): void {
    if (this.busy() || this.state.unknownPayment() !== null) {
      return;
    }
    this.method.set('');
    this.reference.set('');
    this.paymentOpen.set(true);
  }

  protected closePayment(): void {
    if (this.busy()) {
      return;
    }
    this.paymentOpen.set(false);
  }

  protected submitPayment(): void {
    const invoice = this.state.selected();
    const method = this.method();
    if (invoice === null || method === '' || !this.canSubmit()) {
      return;
    }
    const result = this.state.recordPayment(invoice.id, method, this.reference().trim() || null);
    if (result === 'started') {
      this.paymentOpen.set(false);
    }
  }
}

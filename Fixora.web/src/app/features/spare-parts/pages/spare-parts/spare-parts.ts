import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  computed,
  effect,
  untracked,
  OnInit,
  OnDestroy,
} from '@angular/core';

import { FormBuilder, ReactiveFormsModule, Validators, type AbstractControl } from '@angular/forms';
import { Subscription } from 'rxjs';

import { DataTable } from '../../../../shared/components/data-table/data-table';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { Button } from '../../../../shared/components/button/button';
import { Modal } from '../../../../shared/components/modal/modal';

import { PartsApiService } from '../../services/parts-api.service';
import { MANAGER_PORTAL_ROLES } from '../../../../core/models/auth-role.model';
import { SessionService } from '../../../../core/auth/session.service';

import type { Part, PartUpsert, PartsOrder, PartsOrderCreate, StockAdjust } from '../../models/part.model';
import {
  PART_NAME_MAX_LENGTH,
  PART_SKU_MAX_LENGTH,
  PART_CATEGORY_MAX_LENGTH,
  STOCK_ADJUST_REASON_MAX_LENGTH,
  DEALER_NAME_MAX_LENGTH,
} from '../../models/part.model';

import type {
  DataTableColumn,
  DataTableAction,
  DataTableActionEvent,
  DataTableFilter,
} from '../../../../shared/components/data-table/data-table.models';

const wholeStock = (control: AbstractControl) => Number.isInteger(control.value) && control.value >= 0 && control.value <= 2147483647 ? null : { stockInteger: true };
const money = (control: AbstractControl) => typeof control.value === 'number' && Number.isFinite(control.value) && control.value >= 0 ? null : { money: true };
const nonBlank = (control: AbstractControl) => typeof control.value === 'string' && control.value.trim().length > 0 ? null : { blank: true };

@Component({
  selector: 'app-spare-parts',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    DataTable,
    LoadingState,
    EmptyState,
    ErrorState,
    Button,
    Modal,
  ],
  templateUrl: './spare-parts.html',
  styleUrl: './spare-parts.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpareParts implements OnInit, OnDestroy {
  private readonly partsApi = inject(PartsApiService);
  private readonly session = inject(SessionService);
  private readonly fb = inject(FormBuilder);
  private subscription: Subscription | null = null;
  private requests = new Subscription();

  readonly mutationsEnabled: boolean = false;

  // --- State ---
  readonly parts = signal<readonly Part[]>([]);
  readonly orders = signal<readonly PartsOrder[]>([]);
  readonly loading = signal(false);
  readonly ordersLoading = signal(false);
  readonly error = signal<string | null>(null);
  readonly ordersError = signal<string | null>(null);

  // --- Active tab ---
  readonly activeTab = signal<'parts' | 'orders'>('parts');

  // --- Modal state ---
  readonly showPartForm = signal(false);
  readonly showAdjustForm = signal(false);
  readonly showOrderForm = signal(false);
  readonly editingPart = signal<Part | null>(null);
  readonly adjustingPart = signal<Part | null>(null);
  readonly orderingPart = signal<Part | null>(null);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);

  // --- Part form ---
  readonly partForm = this.fb.nonNullable.group({
    sku: ['', [Validators.maxLength(PART_SKU_MAX_LENGTH)]],
    name: ['', [Validators.required, nonBlank, Validators.maxLength(PART_NAME_MAX_LENGTH)]],
    category: ['', [Validators.maxLength(PART_CATEGORY_MAX_LENGTH)]],
    quantity: [0, [Validators.required, Validators.min(0), wholeStock]],
    reorderLevel: [3, [Validators.required, Validators.min(0), wholeStock]],
    unitCost: [0, [Validators.required, Validators.min(0), money]],
    sellPrice: [0, [Validators.required, Validators.min(0), money]],
  });

  // --- Adjust form ---
  readonly adjustForm = this.fb.nonNullable.group({
    delta: [0, [Validators.required]],
    reason: ['', [Validators.required, nonBlank, Validators.maxLength(STOCK_ADJUST_REASON_MAX_LENGTH)]],
  });

  // --- Order form ---
  readonly orderForm = this.fb.nonNullable.group({
    qty: [1, [Validators.required, Validators.min(1), wholeStock]],
    dealer: ['', [Validators.required, nonBlank, Validators.maxLength(DEALER_NAME_MAX_LENGTH)]],
    unitCost: [0, [Validators.required, Validators.min(0), money]],
  });

  // --- Low stock count ---
  readonly lowStockCount = computed(
    () => this.parts().filter(p => p.low).length,
  );

  // --- Table columns ---
  readonly partColumns: readonly DataTableColumn<Part>[] = [
    { key: 'sku', header: 'SKU', value: (r) => r.sku, sortable: true },
    { key: 'name', header: 'Name', value: (r) => r.name, sortable: true },
    { key: 'category', header: 'Category', value: (r) => r.category, sortable: true },
    { key: 'quantity', header: 'Stock', value: (r) => r.quantity, sortable: true, align: 'end' },
    { key: 'reorderLevel', header: 'Reorder At', value: (r) => r.reorderLevel, sortable: true, align: 'end' },
    { key: 'unitCost', header: 'Unit Cost', value: (r) => r.unitCost, sortable: true, align: 'end' },
    { key: 'sellPrice', header: 'Sell Price', value: (r) => r.sellPrice, sortable: true, align: 'end' },
    { key: 'daysLeft', header: 'Days Left', value: (r) => r.daysLeft >= 99 ? '99+' : Math.round(r.daysLeft), sortable: true, align: 'end' },
    { key: 'status', header: 'Status', value: (r) => r.low ? 'Low Stock' : 'In Stock', sortable: true },
  ];

  readonly partActions: readonly DataTableAction<Part>[] = [
    { id: 'edit', label: 'Edit Part', disabled: () => true },
    { id: 'adjust', label: 'Adjust Stock', disabled: () => true },
    { id: 'order', label: 'Place Order', disabled: () => true },
  ];

  readonly partFilter: DataTableFilter<Part> = {
    label: 'Stock Status',
    options: [
      { label: 'Low Stock', value: 'low' },
      { label: 'In Stock', value: 'ok' },
    ],
    matches: (row, value) =>
      value === 'low' ? row.low : !row.low,
  };

  readonly partRowKey = (row: Part) => row.id;

  // --- Order table columns ---
  readonly orderColumns: readonly DataTableColumn<PartsOrder>[] = [
    { key: 'partName', header: 'Part', value: (r) => r.partName, sortable: true },
    { key: 'qty', header: 'Qty', value: (r) => r.qty, sortable: true, align: 'end' },
    { key: 'dealer', header: 'Dealer', value: (r) => r.dealer, sortable: true },
    { key: 'unitCost', header: 'Unit Cost', value: (r) => r.unitCost, sortable: true, align: 'end' },
    { key: 'status', header: 'Status', value: (r) => r.status, sortable: true },
    { key: 'createdAt', header: 'Ordered', value: (r) => r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '', sortable: true },
    { key: 'deliveredAt', header: 'Delivered', value: (r) => r.deliveredAt ? new Date(r.deliveredAt).toLocaleDateString() : '', sortable: true },
  ];

  readonly orderActions: readonly DataTableAction<PartsOrder>[] = [
    { id: 'deliver', label: 'Mark Delivered', disabled: () => true },
  ];

  readonly orderRowKey = (row: PartsOrder) => row.id;

  // --- Session tracking ---
  private sessionId: ReturnType<SessionService["session"]> = null;

  constructor() {
    effect(() => {
      const current = this.session.session();
      untracked(() => {
        if (current !== this.sessionId || !this.isSessionValid()) {
          this.clearSessionState();
        }
      });
    });
  }

  private clearSessionState(): void {
    this.subscription?.unsubscribe();
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.sessionId = null;
    this.parts.set([]);
    this.loading.set(false);
    this.error.set(null);
    this.orders.set([]); this.ordersLoading.set(false); this.ordersError.set(null); this.submitting.set(false); this.submitError.set(null); this.showPartForm.set(false); this.showAdjustForm.set(false); this.showOrderForm.set(false); this.editingPart.set(null); this.adjustingPart.set(null); this.orderingPart.set(null); this.partForm.reset(); this.adjustForm.reset(); this.orderForm.reset(); this.activeTab.set('parts');
  }

  ngOnInit(): void {
    this.sessionId = this.session.isAuthenticated() ? this.session.session() : null;
    this.loadParts();
  }

  ngOnDestroy(): void {
    this.clearSessionState();
    this.requests.unsubscribe();
  }

  private isSessionValid(): boolean {
    const current = this.session.isAuthenticated() ? this.session.session() : null;
    return current !== null && current === this.sessionId && this.session.hasAnyRole(MANAGER_PORTAL_ROLES);
  }

  loadParts(): void {
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    if (this.loading()) return;

    this.loading.set(true);
    this.error.set(null);

    this.subscription?.unsubscribe();
    this.subscription = this.partsApi.getParts().subscribe({
      next: (parts) => {
        if (!this.isSessionValid()) return;
        this.parts.set(parts);
        this.loading.set(false);
      },
      error: () => {
        if (!this.isSessionValid()) return;
        this.error.set(
          'Failed to load parts.',
        );
        this.loading.set(false);
      },
    });
  }

  loadOrders(): void {
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    if (this.ordersLoading()) return;

    this.ordersLoading.set(true);
    this.ordersError.set(null);

    this.requests.add(this.partsApi.getOrders().subscribe({
      next: (orders) => {
        if (!this.isSessionValid()) return;
        this.orders.set(orders);
        this.ordersLoading.set(false);
      },
      error: () => {
        if (!this.isSessionValid()) return;
        this.ordersError.set(
          'Failed to load orders.',
        );
        this.ordersLoading.set(false);
      },
    }));
  }

  switchTab(tab: 'parts' | 'orders'): void {
    this.activeTab.set(tab);

    if (tab === 'orders' && this.orders().length === 0) {
      this.loadOrders();
    }
  }

  // --- Part CRUD ---
  openCreatePart(): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    this.editingPart.set(null);
    this.partForm.reset({
      sku: '', name: '', category: '',
      quantity: 0, reorderLevel: 3, unitCost: 0, sellPrice: 0,
    });
    this.submitError.set(null);
    this.showPartForm.set(true);
  }

  openEditPart(part: Part): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    this.editingPart.set(part);
    this.partForm.patchValue({
      sku: part.sku,
      name: part.name,
      category: part.category,
      quantity: part.quantity,
      reorderLevel: part.reorderLevel,
      unitCost: part.unitCost,
      sellPrice: part.sellPrice,
    });
    this.submitError.set(null);
    this.showPartForm.set(true);
  }

  submitPart(): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    if (this.partForm.invalid || this.submitting()) return;

    this.submitting.set(true);
    this.submitError.set(null);

    const value = this.partForm.getRawValue();
    const request: PartUpsert = {
      sku: value.sku.trim(),
      name: value.name.trim(),
      category: value.category.trim(),
      quantity: value.quantity,
      reorderLevel: value.reorderLevel,
      unitCost: value.unitCost,
      sellPrice: value.sellPrice,
    };

    const editing = this.editingPart();
    const obs = editing
      ? this.partsApi.updatePart(editing.id, request)
      : this.partsApi.createPart(request);

    this.requests.add(obs.subscribe({
      next: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.showPartForm.set(false);
        this.loadParts();
      },
      error: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.submitError.set(
          'Failed to save part.',
        );
      },
    }));
  }

  // --- Stock Adjust ---
  openAdjustStock(part: Part): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    this.adjustingPart.set(part);
    this.adjustForm.reset({ delta: 0, reason: '' });
    this.submitError.set(null);
    this.showAdjustForm.set(true);
  }

  submitAdjust(): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    const part = this.adjustingPart();
    if (!part || this.adjustForm.invalid || this.submitting()) return;

    const value = this.adjustForm.getRawValue();
    if (value.delta === 0) return;

    this.submitting.set(true);
    this.submitError.set(null);

    const request: StockAdjust = {
      delta: value.delta,
      reason: value.reason.trim(),
    };

    this.requests.add(this.partsApi.adjustStock(part.id, request).subscribe({
      next: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.showAdjustForm.set(false);
        this.loadParts();
      },
      error: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.submitError.set(
          'Stock adjustment failed.',
        );
      },
    }));
  }

  // --- Place Order ---
  openPlaceOrder(part: Part): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    this.orderingPart.set(part);
    this.orderForm.reset({ qty: 1, dealer: '', unitCost: part.unitCost });
    this.submitError.set(null);
    this.showOrderForm.set(true);
  }

  submitOrder(): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    const part = this.orderingPart();
    if (!part || this.orderForm.invalid || this.submitting()) return;

    this.submitting.set(true);
    this.submitError.set(null);

    const value = this.orderForm.getRawValue();
    const request: PartsOrderCreate = {
      partId: part.id,
      qty: value.qty,
      dealer: value.dealer.trim(),
      unitCost: value.unitCost,
      insightId: null,
    };

    this.requests.add(this.partsApi.placeOrder(request).subscribe({
      next: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.showOrderForm.set(false);
        this.loadParts();
        if (this.activeTab() === 'orders') {
          this.loadOrders();
        }
      },
      error: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.submitError.set(
          'Failed to place order.',
        );
      },
    }));
  }

  // --- Mark Delivered ---
  markDelivered(order: PartsOrder): void {
    if (!this.mutationsEnabled) return;
    if (!this.isSessionValid()) { this.clearSessionState(); return; }
    if (order.status !== 'Placed' || this.submitting()) return;

    this.submitting.set(true);

    this.requests.add(this.partsApi.markDelivered(order.id).subscribe({
      next: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.loadOrders();
        this.loadParts();
      },
      error: () => {
        if (!this.isSessionValid()) return;
        this.submitting.set(false);
        this.ordersError.set(
          'Failed to mark delivered.',
        );
      },
    }));
  }

  // --- Table action handler ---
  onPartAction(event: DataTableActionEvent<Part>): void {
    switch (event.actionId) {
      case 'edit':
        this.openEditPart(event.row);
        break;
      case 'adjust':
        this.openAdjustStock(event.row);
        break;
      case 'order':
        this.openPlaceOrder(event.row);
        break;
    }
  }

  onOrderAction(event: DataTableActionEvent<PartsOrder>): void {
    if (event.actionId === 'deliver') {
      this.markDelivered(event.row);
    }
  }

  closePartForm(): void {
    this.showPartForm.set(false);
  }

  closeAdjustForm(): void {
    this.showAdjustForm.set(false);
  }

  closeOrderForm(): void {
    this.showOrderForm.set(false);
  }
}

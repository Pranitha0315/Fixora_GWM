import { DecimalPipe } from '@angular/common';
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

import { Subscription } from 'rxjs';

import { DataTable } from '../../../../shared/components/data-table/data-table';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { Button } from '../../../../shared/components/button/button';

import { PartsApiService } from '../../../spare-parts/services/parts-api.service';
import { MANAGER_PORTAL_ROLES } from '../../../../core/models/auth-role.model';
import { SessionService } from '../../../../core/auth/session.service';

import type { Part } from '../../../spare-parts/models/part.model';
import type {
  DataTableColumn,
  DataTableFilter,
} from '../../../../shared/components/data-table/data-table.models';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [
    DecimalPipe,
    DataTable,
    LoadingState,
    EmptyState,
    ErrorState,
    Button,
  ],
  templateUrl: './inventory.html',
  styleUrl: './inventory.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Inventory implements OnInit, OnDestroy {
  private readonly partsApi = inject(PartsApiService);
  private readonly session = inject(SessionService);
  private subscription: Subscription | null = null;
  private requests = new Subscription();

  readonly parts = signal<readonly Part[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly activeView = signal<'all' | 'low-stock'>('all');

  private sessionId: ReturnType<SessionService["session"]> = null;

  // --- Computed ---
  readonly lowStockParts = computed(() => this.parts().filter(p => p.low));
  readonly inStockParts = computed(() => this.parts().filter(p => !p.low));
  readonly totalQuantity = computed(() => this.parts().reduce((sum, p) => sum + p.quantity, 0));
  readonly totalValue = computed(() => this.parts().reduce((sum, p) => sum + p.quantity * p.unitCost, 0));
  readonly lowStockCount = computed(() => this.lowStockParts().length);

  readonly displayParts = computed(() =>
    this.activeView() === 'low-stock' ? this.lowStockParts() : this.parts(),
  );

  // --- Table columns ---
  readonly columns: readonly DataTableColumn<Part>[] = [
    { key: 'sku', header: 'SKU', value: (r) => r.sku, sortable: true },
    { key: 'name', header: 'Part Name', value: (r) => r.name, sortable: true },
    { key: 'category', header: 'Category', value: (r) => r.category, sortable: true },
    { key: 'quantity', header: 'In Stock', value: (r) => r.quantity, sortable: true, align: 'end' },
    { key: 'reorderLevel', header: 'Reorder At', value: (r) => r.reorderLevel, sortable: true, align: 'end' },
    { key: 'daysLeft', header: 'Days Left', value: (r) => r.daysLeft >= 99 ? '99+' : Math.round(r.daysLeft), sortable: true, align: 'end' },
    { key: 'unitCost', header: 'Unit Cost', value: (r) => r.unitCost, sortable: true, align: 'end' },
    { key: 'stockValue', header: 'Stock Value', value: (r) => Math.round(r.quantity * r.unitCost), sortable: true, align: 'end' },
    { key: 'status', header: 'Status', value: (r) => r.low ? 'Low Stock' : 'OK', sortable: true },
  ];

  readonly categoryFilter: DataTableFilter<Part> = {
    label: 'Category',
    options: [],
    matches: (row, value) => row.category === value,
  };

  readonly rowKey = (row: Part) => row.id;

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
    this.activeView.set('all');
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
          'Failed to load inventory.',
        );
        this.loading.set(false);
      },
    });
  }

  switchView(view: 'all' | 'low-stock'): void {
    this.activeView.set(view);
  }
}

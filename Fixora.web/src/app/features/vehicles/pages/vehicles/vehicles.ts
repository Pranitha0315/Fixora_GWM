import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { Button } from '../../../../shared/components/button/button';
import { DataTable } from '../../../../shared/components/data-table/data-table';
import type {
  DataTableAction,
  DataTableActionEvent,
  DataTableColumn,
  DataTableFilter,
} from '../../../../shared/components/data-table/data-table.models';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { Alert } from '../../../../shared/components/alert/alert';

import { JOB_STATUSES } from '../../../job-cards/models/job-card.model';
import type { VehicleListItem } from '../../models/vehicle.model';
import { VehicleStateService } from '../../services/vehicle-state.service';

const COLUMNS: readonly DataTableColumn<VehicleListItem>[] = [
  {
    key: 'vehicleLabel',
    header: 'Vehicle',
    value: row => row.vehicleLabel,
    sortable: true,
    searchable: true,
  },
  {
    key: 'customerName',
    header: 'Customer',
    value: row => row.customerName,
    sortable: true,
    searchable: true,
  },
  {
    key: 'latestJobNumber',
    header: 'Latest job',
    value: row => row.latestJobNumber,
    sortable: true,
    searchable: true,
  },
  {
    key: 'latestJobStatus',
    header: 'Latest job status',
    value: row => row.latestJobStatus,
    sortable: true,
  },
  {
    key: 'jobCount',
    header: 'Linked jobs',
    value: row => row.jobCount,
    sortable: true,
    align: 'end',
  },
  {
    key: 'consistency',
    header: 'Record check',
    value: row =>
      row.labelConsistent && row.customerConsistent
        ? 'Consistent'
        : 'Review linked labels',
    sortable: true,
  },
];

@Component({
  selector: 'app-vehicles',
  imports: [Alert, Button, DataTable, EmptyState, ErrorState, LoadingState],
  templateUrl: './vehicles.html',
  styleUrl: './vehicles.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Vehicles implements OnInit {
  readonly state = inject(VehicleStateService);
  private readonly router = inject(Router);

  readonly statuses = JOB_STATUSES;
  readonly statusFilter = signal('');
  readonly columns = COLUMNS;
  readonly actions: readonly DataTableAction<VehicleListItem>[] = [
    { id: 'open', label: 'View' },
  ];

  readonly vehicleKey = (row: VehicleListItem): string => row.vehicleId;

  readonly filteredVehicles = computed(() => {
    const status = this.statusFilter();
    const rows = this.state.vehicles();

    if (!status) {
      return rows;
    }

    return rows.filter(row => row.latestJobStatus === status);
  });

  readonly customerFilter = computed<DataTableFilter<VehicleListItem>>(() => {
    const seen = new Map<string, string>();

    for (const vehicle of this.state.vehicles()) {
      seen.set(vehicle.customerId, vehicle.customerName);
    }

    return {
      label: 'Customer',
      options: [...seen.entries()]
        .map(([value, label]) => ({ value, label }))
        .sort((left, right) => left.label.localeCompare(right.label)),
      matches: (row, value) =>
        row.customerId.toLowerCase() === value.toLowerCase(),
    };
  });

  ngOnInit(): void {
    if (this.state.listPhase() === 'idle') {
      this.state.loadList();
    }
  }

  refresh(): void {
    this.state.loadList();
  }

  cancel(): void {
    this.state.cancelList();
  }

  onStatusFilter(event: Event): void {
    this.statusFilter.set((event.target as HTMLSelectElement).value);
  }

  onAction(event: DataTableActionEvent<VehicleListItem>): void {
    if (event.actionId !== 'open') {
      return;
    }

    void this.router.navigate(['/vehicles', event.row.vehicleId]);
  }
}

import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Alert } from '../../../../shared/components/alert/alert';
import { Button } from '../../../../shared/components/button/button';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import type { StatusBadgeTone } from '../../../../shared/components/status-badge/status-badge';

import { isKnownJobStatus } from '../../../job-cards/models/job-card.model';
import type { EvidenceLoadState } from '../../models/vehicle.model';
import { VehicleStateService } from '../../services/vehicle-state.service';

const JOB_TONES: Readonly<Record<string, StatusBadgeTone>> = {
  Open: 'info',
  Inspecting: 'info',
  AwaitingManagerReview: 'warning',
  AwaitingCustomerApproval: 'primary',
  AwaitingRelease: 'warning',
  InProgress: 'primary',
  Paused: 'neutral',
  Completed: 'success',
  Closed: 'neutral',
};

@Component({
  selector: 'app-vehicle-detail',
  imports: [
    DatePipe,
    RouterLink,
    Alert,
    Button,
    EmptyState,
    ErrorState,
    LoadingState,
    StatusBadge,
  ],
  templateUrl: './vehicle-detail.html',
  styleUrl: '../vehicles/vehicles.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleDetail implements OnInit {
  readonly state = inject(VehicleStateService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        this.state.openVehicle(params.get('vehicleId'));
      });
  }

  refresh(): void {
    this.state.loadList();
  }

  evidenceFor(jobId: string): EvidenceLoadState {
    return (
      this.state.evidenceByJobId()[jobId] ?? {
        phase: 'idle',
        error: null,
        record: null,
      }
    );
  }

  loadEvidence(jobId: string): void {
    this.state.loadEvidence(jobId);
  }

  cancelEvidence(jobId: string): void {
    this.state.cancelEvidence(jobId);
  }

  jobTone(status: string): StatusBadgeTone {
    return isKnownJobStatus(status) ? JOB_TONES[status] : 'neutral';
  }
}

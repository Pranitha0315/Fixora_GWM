import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Subject, Subscription, pairwise, takeUntil } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';

import { JOB_CARDS_LIST_LIMIT } from '../../job-cards/models/job-card.model';
import type { JobSummaryDto } from '../../job-cards/models/job-card.model';
import type { JobCardsErrorResolution } from '../../job-cards/models/job-card.model';
import { JobCardApiService } from '../../job-cards/services/job-card-api.service';
import { resolveJobCardsError } from '../../job-cards/utils/job-card-error.mapper';

import type { EvidenceLoadState } from '../models/vehicle.model';
import {
  aggregateVehicles,
  buildServiceHistory,
  isBoundedJobList,
  isVehicleId,
  sameVehicle,
  toEvidenceJobView,
} from '../utils/vehicle.util';

const SIGNED_OUT_ERROR: JobCardsErrorResolution = {
  kind: 'unauthorized',
  outcome: 'not-applicable',
  message: 'Your session is no longer authorized. Please sign in again.',
  requiresRefresh: false,
  requiresSignIn: true,
};

/**
 * Route-scoped vehicle read model.
 *
 * Loads GET /api/v1/manager/jobs?activeOnly=false (bounded at 200) and
 * optional GET /api/v1/manager/jobs/{id} for evidence metadata.
 * No vehicle create, edit, or delete. No media fetch. No polling.
 */
@Injectable()
export class VehicleStateService {
  private readonly api = inject(JobCardApiService);
  private readonly session = inject(SessionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly listCancel = new Subject<void>();
  private readonly evidenceSubs = new Map<string, Subscription>();
  private readonly evidenceGeneration = new Map<string, number>();

  private listGeneration = 0;

  readonly listPhase = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly jobs = signal<readonly JobSummaryDto[]>([]);
  readonly listError = signal<JobCardsErrorResolution | null>(null);
  readonly listBounded = signal(false);
  readonly selectedVehicleId = signal<string | null>(null);
  readonly routeIdState = signal<'none' | 'invalid' | 'valid'>('none');
  readonly evidenceByJobId = signal<
    Readonly<Record<string, EvidenceLoadState>>
  >({});

  readonly vehicles = computed(() => aggregateVehicles(this.jobs()));

  readonly selectedVehicle = computed(() => {
    const id = this.selectedVehicleId();

    if (!id) {
      return null;
    }

    return (
      this.vehicles().find(vehicle =>
        sameVehicle(vehicle.vehicleId, id),
      ) ?? null
    );
  });

  readonly serviceHistory = computed(() => {
    const id = this.selectedVehicleId();

    if (!id) {
      return [];
    }

    return buildServiceHistory(this.jobs(), id);
  });

  readonly listLimit = JOB_CARDS_LIST_LIMIT;

  constructor() {
    toObservable(this.session.session)
      .pipe(pairwise(), takeUntilDestroyed())
      .subscribe(([previous, next]) => {
        if (previous && !next) {
          this.clearForSignedOutSession();
        }
      });

    this.destroyRef.onDestroy(() => {
      this.listCancel.next();
      this.listCancel.complete();
      this.cancelAllEvidence();
    });
  }

  loadList(): void {
    const generation = ++this.listGeneration;
    this.listPhase.set('loading');
    this.listError.set(null);
    this.listCancel.next();

    this.api
      .getJobCards({ activeOnly: false })
      .pipe(
        takeUntil(this.listCancel),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: jobs => {
          if (generation !== this.listGeneration) {
            return;
          }

          this.jobs.set(jobs);
          this.listBounded.set(isBoundedJobList(jobs.length));
          this.listPhase.set('ready');
        },
        error: (error: unknown) => {
          if (generation !== this.listGeneration) {
            return;
          }

          this.listError.set(resolveJobCardsError(error, 'read'));
          this.listPhase.set('error');
        },
      });
  }

  cancelList(): void {
    this.listGeneration += 1;
    this.listCancel.next();

    if (this.listPhase() === 'loading') {
      this.listPhase.set(this.jobs().length > 0 ? 'ready' : 'idle');
    }
  }

  openVehicle(raw: string | null): void {
    if (!isVehicleId(raw)) {
      this.routeIdState.set('invalid');
      this.selectedVehicleId.set(null);
      this.evidenceByJobId.set({});
      this.cancelAllEvidence();
      return;
    }

    const changed = !sameVehicle(this.selectedVehicleId() ?? '', raw);
    this.routeIdState.set('valid');
    this.selectedVehicleId.set(raw);

    if (changed) {
      this.evidenceByJobId.set({});
      this.cancelAllEvidence();
    }

    if (this.listPhase() === 'idle') {
      this.loadList();
    }
  }

  loadEvidence(jobId: string): void {
    const vehicleId = this.selectedVehicleId();

    if (!vehicleId || !isVehicleId(jobId)) {
      return;
    }

    const history = this.serviceHistory();

    if (
      !history.some(
        entry => entry.jobId.toLowerCase() === jobId.toLowerCase(),
      )
    ) {
      return;
    }

    this.evidenceSubs.get(jobId)?.unsubscribe();
    const generation = (this.evidenceGeneration.get(jobId) ?? 0) + 1;
    this.evidenceGeneration.set(jobId, generation);
    this.patchEvidence(jobId, {
      phase: 'loading',
      error: null,
      record: null,
    });

    const subscription = this.api
      .getJobCard(jobId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: detail => {
          if (this.evidenceGeneration.get(jobId) !== generation) {
            return;
          }

          if (
            !sameVehicle(detail.job.vehicleId, vehicleId) ||
            detail.job.id.toLowerCase() !== jobId.toLowerCase()
          ) {
            this.patchEvidence(jobId, {
              phase: 'mismatch',
              error: null,
              record: null,
            });
            return;
          }

          this.patchEvidence(jobId, {
            phase: 'ready',
            error: null,
            record: toEvidenceJobView(detail),
          });
        },
        error: (error: unknown) => {
          if (this.evidenceGeneration.get(jobId) !== generation) {
            return;
          }

          this.patchEvidence(jobId, {
            phase: 'error',
            error: resolveJobCardsError(error, 'read'),
            record: null,
          });
        },
      });

    this.evidenceSubs.set(jobId, subscription);
  }

  cancelEvidence(jobId: string): void {
    this.evidenceSubs.get(jobId)?.unsubscribe();
    this.evidenceSubs.delete(jobId);
    this.evidenceGeneration.set(
      jobId,
      (this.evidenceGeneration.get(jobId) ?? 0) + 1,
    );

    const current = this.evidenceByJobId()[jobId];

    if (current?.phase === 'loading') {
      this.patchEvidence(jobId, {
        phase: 'idle',
        error: null,
        record: null,
      });
    }
  }

  private patchEvidence(jobId: string, state: EvidenceLoadState): void {
    this.evidenceByJobId.update(current => ({
      ...current,
      [jobId]: state,
    }));
  }

  private cancelAllEvidence(): void {
    for (const subscription of this.evidenceSubs.values()) {
      subscription.unsubscribe();
    }

    this.evidenceSubs.clear();
    this.evidenceGeneration.clear();
  }

  private clearForSignedOutSession(): void {
    this.listGeneration += 1;
    this.listCancel.next();
    this.cancelAllEvidence();
    this.jobs.set([]);
    this.listBounded.set(false);
    this.listPhase.set('error');
    this.listError.set(SIGNED_OUT_ERROR);
    this.evidenceByJobId.set({});
  }
}

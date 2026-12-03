import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';
import type { Subscription } from 'rxjs';

import { SessionService } from '../../../../core/auth/session.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { MANAGER_PORTAL_ROLES } from '../../../../core/models/auth-role.model';
import type { AuthSession } from '../../../../core/models/auth-session.model';
import { Button } from '../../../../shared/components/button/button';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import type { MechanicRosterDto } from '../../../bookings/models/booking-support.model';
import { BookingActionApiService } from '../../../bookings/services/booking-action-api.service';
import { MechanicInvitations } from '../../components/mechanic-invitations/mechanic-invitations';

/**
 * Mechanic roster (`GET api/v1/manager/mechanics`: id, name, employee code,
 * on-duty flag, active jobs) plus invitations for new mechanics.
 */
@Component({
  selector: 'app-mechanics',
  standalone: true,
  imports: [Button, EmptyState, ErrorState, LoadingState, StatusBadge, MechanicInvitations],
  styleUrl: './mechanics.scss',
  templateUrl: './mechanics.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Mechanics implements OnInit, OnDestroy {
  private readonly api = inject(BookingActionApiService);
  private readonly session = inject(SessionService);

  private bound: AuthSession | null = null;
  private epoch = 0;
  private sub: Subscription | null = null;

  protected readonly mechanics = signal<readonly MechanicRosterDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<'failed' | 'restricted' | null>(null);

  constructor() {
    effect(() => {
      const current = this.session.session();
      untracked(() => {
        if (this.bound !== null && current !== this.bound) {
          this.clear();
        }
      });
    });
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.clear();
  }

  private valid(): boolean {
    return (
      this.bound !== null &&
      this.session.session() === this.bound &&
      this.session.isAuthenticated() &&
      this.session.hasAnyRole(MANAGER_PORTAL_ROLES)
    );
  }

  private clear(): void {
    this.epoch += 1;
    this.sub?.unsubscribe();
    this.sub = null;
    this.bound = null;
    this.mechanics.set([]);
    this.loading.set(false);
    this.loaded.set(false);
    this.error.set(null);
  }

  protected load(): void {
    if (!this.session.isAuthenticated()) {
      this.clear();
      return;
    }
    this.bound = this.session.session();
    const epoch = this.epoch;
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.sub = this.api.getMechanics().subscribe({
      next: (list) => {
        if (epoch !== this.epoch || !this.valid()) {
          return;
        }
        this.mechanics.set(list);
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch || !this.valid()) {
          return;
        }
        this.mechanics.set([]);
        this.loaded.set(false);
        this.loading.set(false);
        this.error.set(error instanceof ApiError && error.status === 403 ? 'restricted' : 'failed');
      },
    });
  }
}

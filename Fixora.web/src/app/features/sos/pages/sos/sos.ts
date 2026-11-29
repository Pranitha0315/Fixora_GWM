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
import type { Subscription } from 'rxjs';

import { Alert } from '../../../../shared/components/alert/alert';
import { Button } from '../../../../shared/components/button/button';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { Modal } from '../../../../shared/components/modal/modal';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';

import {
  SOS_LIST_LIMIT,
  SOS_STATUSES,
  SOS_STATUS_LABELS,
} from '../../models/sos.model';
import type { SosRequest, SosStatus, SosView } from '../../models/sos.model';
import { SosRealtimeService } from '../../services/sos-realtime.service';
import { SosStateService, categoryLabel } from '../../services/sos-state.service';
import {
  formatSosCoordinates,
  formatSosTimestamp,
  sosStatusTone,
} from '../../utils/sos-format';
import {
  canAcknowledge,
  canDispatch,
  genericStatusTargets,
  isTerminalSosStatus,
} from '../../utils/sos-transitions';

interface PendingAction {
  readonly kind: 'acknowledge' | 'status' | 'dispatch';
  readonly sosId: string;
  readonly target: SosStatus | null;
}

@Component({
  selector: 'app-sos',
  standalone: true,
  imports: [Alert, Button, EmptyState, ErrorState, LoadingState, Modal, StatusBadge],
  templateUrl: './sos.html',
  styleUrl: './sos.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sos implements OnInit, OnDestroy {
  protected readonly state = inject(SosStateService);
  protected readonly realtime = inject(SosRealtimeService);

  private readonly subscriptions: Subscription[] = [];

  protected readonly listLimit = SOS_LIST_LIMIT;
  protected readonly statuses = SOS_STATUSES;
  protected readonly statusLabels = SOS_STATUS_LABELS;
  protected readonly categoryLabel = categoryLabel;
  protected readonly formatTime = formatSosTimestamp;
  protected readonly tone = sosStatusTone;
  protected readonly coordinates = formatSosCoordinates;
  protected readonly canAcknowledge = canAcknowledge;
  protected readonly canDispatch = canDispatch;
  protected readonly isTerminal = isTerminalSosStatus;
  protected readonly targetsFor = genericStatusTargets;

  protected readonly pendingAction = signal<PendingAction | null>(null);
  protected readonly noteText = signal('');
  protected readonly mechanicId = signal('');

  protected readonly busy = computed(() => this.state.mutation() !== null);
  protected readonly actionBlocked = computed(
    () => this.busy() || this.state.unknownOutcome() !== null,
  );

  protected readonly actionItem = computed<SosRequest | null>(() => {
    const action = this.pendingAction();
    return action === null
      ? null
      : (this.state.requests().find((item) => item.id === action.sosId) ??
          null);
  });

  protected readonly actionTitle = computed(() => {
    const action = this.pendingAction();
    if (action === null) {
      return '';
    }
    switch (action.kind) {
      case 'acknowledge':
        return 'Acknowledge SOS request';
      case 'dispatch':
        return 'Dispatch a mechanic';
      default:
        return `Mark as ${SOS_STATUS_LABELS[action.target as SosStatus]}`;
    }
  });

  protected readonly selectedMechanicEligible = computed(() =>
    this.state.roster().some((mechanic) => mechanic.id === this.mechanicId()),
  );

  constructor() {
    // Revoked access (HTTP 403) also closes the live connection.
    effect(() => {
      if (this.state.loadError() === 'restricted') {
        untracked(() => this.realtime.revokeAccess());
      }
    });
    // Close any open dialog if the record disappears or state is cleared.
    effect(() => {
      if (this.pendingAction() !== null && this.actionItem() === null) {
        untracked(() => this.closeAction());
      }
    });
  }

  ngOnInit(): void {
    this.state.load();
    this.subscriptions.push(
      this.realtime.invalidated$.subscribe(() => this.state.invalidate()),
      this.realtime.connected$.subscribe(() => this.state.invalidate()),
    );
    void this.realtime.start();
  }

  ngOnDestroy(): void {
    for (const subscription of this.subscriptions) {
      subscription.unsubscribe();
    }
    this.subscriptions.length = 0;
    this.realtime.stop();
    this.state.reset();
  }

  protected setView(view: SosView): void {
    this.state.setView(view);
  }

  protected onSearch(event: Event): void {
    this.state.search.set((event.target as HTMLInputElement).value);
  }

  protected onStatusFilter(event: Event): void {
    this.state.statusFilter.set(
      (event.target as HTMLSelectElement).value as SosStatus | 'all',
    );
  }

  protected onNote(event: Event): void {
    this.noteText.set((event.target as HTMLTextAreaElement).value);
  }

  protected onMechanic(event: Event): void {
    this.mechanicId.set((event.target as HTMLSelectElement).value);
  }

  protected openAction(
    kind: PendingAction['kind'],
    item: SosRequest,
    target: SosStatus | null = null,
  ): void {
    if (this.actionBlocked()) {
      return;
    }
    this.noteText.set('');
    this.mechanicId.set('');
    if (kind === 'dispatch') {
      this.state.loadRoster();
    }
    this.pendingAction.set({ kind, sosId: item.id, target });
  }

  protected closeAction(): void {
    if (this.busy()) {
      return;
    }
    this.pendingAction.set(null);
    this.noteText.set('');
    this.mechanicId.set('');
  }

  protected confirmAction(): void {
    const action = this.pendingAction();
    if (action === null || this.actionBlocked()) {
      return;
    }
    const note = this.noteText().trim() || null;
    const result =
      action.kind === 'acknowledge'
        ? this.state.acknowledge(action.sosId, note)
        : action.kind === 'dispatch'
          ? this.state.dispatch(action.sosId, this.mechanicId(), note)
          : this.state.updateStatus(action.sosId, action.target as SosStatus, note);

    if (result === 'started') {
      this.pendingAction.set(null);
      this.noteText.set('');
      this.mechanicId.set('');
    }
  }

  protected trackById(_: number, item: SosRequest): string {
    return item.id;
  }
}

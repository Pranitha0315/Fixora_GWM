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
import { OsmMap } from '../../../../shared/components/osm-map/osm-map';
import type { MapMarker } from '../../../../shared/components/osm-map/osm-map';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { googleMapsDirectionsUrl, isValidLatLng } from '../../../../shared/utils/geo';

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

/** Marker colour by SOS status. Received pulses; closed records are grey. */
const SOS_PIN_COLOURS: Readonly<Record<SosStatus, string>> = {
  Received: '#e5393b',
  Acknowledged: '#f59e0b',
  Dispatched: '#f59e0b',
  OnSite: '#2563eb',
  Resolved: '#8a8f98',
  Cancelled: '#8a8f98',
};

interface PendingAction {
  readonly kind: 'acknowledge' | 'status' | 'dispatch';
  readonly sosId: string;
  readonly target: SosStatus | null;
}

@Component({
  selector: 'app-sos',
  standalone: true,
  imports: [Alert, Button, EmptyState, ErrorState, LoadingState, Modal, OsmMap, StatusBadge],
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

  /**
   * Markers come straight from the authorised, loaded SOS list, so they follow
   * every authoritative refresh (including realtime invalidations), drop stale
   * records and are empty after logout or an account switch (state is cleared).
   * Labels contain only category, status and time: no name, phone or note.
   */
  protected readonly markers = computed<readonly MapMarker[]>(() =>
    this.state
      .filtered()
      .filter((item) => isValidLatLng(item.lat, item.lng))
      .map((item) => ({
        id: item.id,
        lat: item.lat as number,
        lng: item.lng as number,
        color: SOS_PIN_COLOURS[item.status] ?? '#8a8f98',
        pulse: item.status === 'Received',
        label: `${categoryLabel(item.category)} · ${SOS_STATUS_LABELS[item.status]}`,
      })),
  );
  protected readonly withoutLocation = computed(
    () => this.state.filtered().length - this.markers().length,
  );
  protected readonly navUrl = googleMapsDirectionsUrl;

  protected onMarkerSelected(id: string): void {
    this.state.select(id);
    const reduce =
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById('sos-item-' + id)
      ?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }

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

  /** Only an on-duty mechanic from the loaded roster can be dispatched (the backend checks it too). */
  protected readonly selectedMechanicEligible = computed(() =>
    this.state.roster().some((mechanic) => mechanic.id === this.mechanicId() && mechanic.onDuty),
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

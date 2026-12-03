import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';

import { settingsOf, utcDate } from '../../features/control/models/control.model';
import type { ControlModeName, ControlUpdate } from '../../features/control/models/control.model';
import { ControlModeService } from '../../features/control/services/control-mode.service';

type BoolKey = 'autoWhenAway' | 'autoBookings' | 'autoSos';
type NumKey = 'awayMinutes' | 'holdAboveRupees';

/**
 * Header switch: Manager mode (every hop waits for a manager) or Auto mode
 * (the system forwards, releases, confirms bookings and dispatches SOS).
 * The pill shows what runs now; the panel lets a manager choose, tune the
 * Auto rules and review what Auto mode did.
 */
@Component({
  selector: 'app-control-switch',
  standalone: true,
  templateUrl: './control-switch.html',
  styleUrl: './control-switch.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class ControlSwitch implements OnInit {
  private readonly control = inject(ControlModeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly status = this.control.status;
  readonly saving = this.control.saving;
  readonly error = this.control.error;
  readonly open = signal(false);
  readonly draft = signal<ControlUpdate | null>(null);

  readonly auto = computed(() => this.status()?.effectiveMode === 'Auto');
  readonly label = computed(() => (this.auto() ? 'Auto mode' : 'Manager mode'));
  readonly recent = computed(() => (this.status()?.recent ?? []).slice(0, 6));
  readonly hint = computed(() =>
    this.status()?.mode === 'Auto'
      ? 'The system forwards proposals, releases customer decisions, confirms bookings and dispatches SOS. Customers still approve every repair.'
      : 'Every proposal, customer decision, booking and SOS waits for a manager.',
  );
  readonly takeOver = computed(() => {
    const s = this.status();
    const at = utcDate(s?.autoTakesOverAt ?? null);
    if (!s || s.effectiveMode === 'Auto' || !at) return null;
    return `Auto mode starts at ${this.clock(at)} if no manager comes back.`;
  });

  ngOnInit(): void {
    this.control.start();
  }

  toggle(): void {
    const next = !this.open();
    this.open.set(next);
    if (!next) return;
    const s = this.status();
    this.draft.set(s ? settingsOf(s) : null);
    this.control.refresh();
    this.control.markSeen();
  }

  close(): void {
    this.open.set(false);
  }

  onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  choose(mode: ControlModeName): void {
    this.control.setMode(mode);
  }

  onCheck(key: BoolKey, event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    this.draft.update((d) => (d ? { ...d, [key]: value } : d));
  }

  onNumber(key: NumKey, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.draft.update((d) => (d ? { ...d, [key]: value } : d));
  }

  saveRules(): void {
    const d = this.draft();
    const s = this.status();
    if (d && s) this.control.save({ ...d, mode: s.mode });
  }

  timeOf(value: string): string {
    const d = utcDate(value);
    return d ? this.clock(d) : '';
  }

  private clock(d: Date): string {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

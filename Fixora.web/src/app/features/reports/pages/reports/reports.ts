import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';

import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { formatRupees } from '../../../billing/utils/money';
import type { SlotUtilisation } from '../../models/report.model';
import { ReportsStateService } from '../../services/reports-state.service';

/** Presentation-only colour bands for idle share. They are NOT backend rules. */
export const IDLE_BANDS = [
  { cls: 'b0', label: 'Under 30%' },
  { cls: 'b1', label: '30% to 50%' },
  { cls: 'b2', label: '50% to 70%' },
  { cls: 'b3', label: 'Over 70%' },
] as const;

const DONUT_RADIUS = 52;
export const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [ErrorState, LoadingState],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Reports implements OnInit, OnDestroy {
  protected readonly state = inject(ReportsStateService);
  protected readonly money = formatRupees;
  protected readonly bands = IDLE_BANDS;
  protected readonly radius = DONUT_RADIUS;
  protected readonly circumference = DONUT_CIRCUMFERENCE;

  /** Backend sends idle share and comeback rate as fractions (0-1). */
  protected readonly percent = (fraction: number): string =>
    `${(fraction * 100).toFixed(1)}%`;

  protected readonly days = computed(() => [
    ...new Set((this.state.metrics()?.slots ?? []).map((s) => s.day)),
  ]);
  protected readonly windows = computed(() => [
    ...new Set((this.state.metrics()?.slots ?? []).map((s) => s.window)),
  ]);

  /** Bar heights use only the two server-provided revenue figures. */
  protected readonly bars = computed(() => {
    const m = this.state.metrics();
    if (m === null) {
      return null;
    }
    const max = Math.max(m.revenueThisWeek, m.revenueFourWeekAvg, 1);
    return {
      max,
      week: Math.round((m.revenueThisWeek / max) * 100),
      avg: Math.round((m.revenueFourWeekAvg / max) * 100),
    };
  });

  protected readonly averageIdle = computed(() => {
    const slots = this.state.metrics()?.slots ?? [];
    return slots.length === 0
      ? null
      : slots.reduce((sum, s) => sum + s.idlePct, 0) / slots.length;
  });

  protected readonly noShowArc = computed(() => {
    const m = this.state.metrics();
    if (m === null || m.appointmentsLast4Weeks <= 0) {
      return 0;
    }
    return Math.min(1, m.noShowsLast4Weeks / m.appointmentsLast4Weeks) * DONUT_CIRCUMFERENCE;
  });

  protected readonly gaugeArc = computed(() => {
    const m = this.state.metrics();
    return m === null ? 0 : Math.min(1, Math.max(0, m.garageComebackRate)) * 100;
  });

  protected cell(day: string, window: string): SlotUtilisation | undefined {
    return this.state.metrics()?.slots.find((s) => s.day === day && s.window === window);
  }

  protected band(fraction: number): string {
    if (fraction < 0.3) {
      return 'b0';
    }
    if (fraction < 0.5) {
      return 'b1';
    }
    return fraction < 0.7 ? 'b2' : 'b3';
  }

  ngOnInit(): void {
    this.state.load();
  }

  ngOnDestroy(): void {
    this.state.reset();
  }
}

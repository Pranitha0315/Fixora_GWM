import {
  ChangeDetectionStrategy,
  Component,
  inject,
} from '@angular/core';
import type { OnInit } from '@angular/core';

import { Alert } from '../../../../shared/components/alert/alert';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';

import { RoadStressHeatmap } from '../../components/road-stress-heatmap/road-stress-heatmap';
import { ScoreWearCharts } from '../../components/score-wear-charts/score-wear-charts';
import {
  LEVEL_FILTERS,
  ROAD_STRESS_WINDOWS,
} from '../../models/drivesense.model';
import type {
  LevelFilter,
  RoadStressWindow,
} from '../../models/drivesense.model';
import { DriveSenseStateService } from '../../services/drivesense-state.service';

@Component({
  selector: 'app-drivesense',
  imports: [Alert, ErrorState, LoadingState, RoadStressHeatmap, ScoreWearCharts],
  templateUrl: './drivesense.html',
  styleUrl: './drivesense.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriveSense implements OnInit {
  protected readonly state = inject(DriveSenseStateService);

  protected readonly levelFilters = LEVEL_FILTERS;
  protected readonly windows = ROAD_STRESS_WINDOWS;

  ngOnInit(): void {
    this.state.load();
  }

  protected setLevel(value: LevelFilter): void {
    this.state.setLevelFilter(value);
  }

  protected setWindow(value: RoadStressWindow): void {
    this.state.setWindow(value);
  }

  protected reloadMap(): void {
    this.state.reloadMap();
  }

  protected onWindowKeydown(event: KeyboardEvent): void {
    this.handleRadioKeydown(event, this.windows, this.state.window(), value =>
      this.setWindow(value),
    );
  }

  protected onLevelKeydown(event: KeyboardEvent): void {
    this.handleRadioKeydown(
      event,
      this.levelFilters,
      this.state.levelFilter(),
      value => this.setLevel(value),
    );
  }

  protected levelLabel(value: LevelFilter): string {
    if (value === 'all') {
      return 'All levels';
    }

    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  private handleRadioKeydown<T>(
    event: KeyboardEvent,
    options: readonly T[],
    current: T,
    select: (value: T) => void,
  ): void {
    const currentIndex = options.indexOf(current);

    if (currentIndex < 0 || options.length === 0) {
      return;
    }

    let nextIndex: number | null = null;

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        nextIndex = (currentIndex + 1) % options.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        nextIndex = (currentIndex - 1 + options.length) % options.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = options.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    select(options[nextIndex]);

    const group = event.currentTarget as HTMLElement | null;
    const buttons = group?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    buttons?.[nextIndex]?.focus();
  }
}

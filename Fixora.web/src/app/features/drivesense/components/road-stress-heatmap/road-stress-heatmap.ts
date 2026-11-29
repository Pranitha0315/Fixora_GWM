import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

import type { LevelFilter, RoadStressCell } from '../../models/drivesense.model';
import type { RoadStressView } from '../../utils/road-stress.util';

@Component({
  selector: 'app-road-stress-heatmap',
  imports: [DecimalPipe],
  templateUrl: './road-stress-heatmap.html',
  styleUrl: './road-stress-heatmap.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoadStressHeatmap {
  readonly view = input.required<RoadStressView>();
  readonly activeLevel = input<LevelFilter>('all');

  protected readonly selectedGeohash = signal<string | null>(null);

  protected readonly selectedCell = computed<RoadStressCell | null>(() => {
    const geohash = this.selectedGeohash();

    if (!geohash) {
      return null;
    }

    return this.view().cells.find(cell => cell.geohash === geohash) ?? null;
  });

  protected trackCell(_index: number, cell: RoadStressCell): string {
    return cell.geohash;
  }

  protected toggleSelect(geohash: string): void {
    this.selectedGeohash.update(current =>
      current === geohash ? null : geohash,
    );
  }

  protected focusCell(geohash: string): void {
    this.selectedGeohash.set(geohash);
  }

  protected onPointSpace(event: Event, geohash: string): void {
    event.preventDefault();
    this.toggleSelect(geohash);
  }
}

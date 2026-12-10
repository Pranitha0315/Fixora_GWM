import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

import { RoadStress3dMap } from '../road-stress-3d-map/road-stress-3d-map';

import type { LevelFilter, RoadStressCell } from '../../models/drivesense.model';
import type { RoadStressView } from '../../utils/road-stress.util';

@Component({
  selector: 'app-road-stress-heatmap',
  imports: [DecimalPipe, RoadStress3dMap],
  templateUrl: './road-stress-heatmap.html',
  styleUrl: './road-stress-heatmap.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoadStressHeatmap {
  readonly view = input.required<RoadStressView>();
  readonly activeLevel = input<LevelFilter>('all');

  protected readonly selectedGeohash = signal<string | null>(null);

  /** Highest rough-road areas first. Only aggregated cells, never trips. */
  protected readonly sortedCells = computed<readonly RoadStressCell[]>(() =>
    [...this.view().cells].sort((a, b) => b.roughRoadPct - a.roughRoadPct),
  );
  protected readonly topCells = computed(() => this.sortedCells().slice(0, 8));
  protected readonly otherCells = computed(() => this.sortedCells().slice(8));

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

  /** Table row button: select the area and fly the 3D map to it. */
  protected showOnMap(geohash: string): void {
    this.selectedGeohash.set(geohash);
  }
}

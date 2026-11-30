import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

import { OsmMap } from '../../../../shared/components/osm-map/osm-map';
import type { MapCircle } from '../../../../shared/components/osm-map/osm-map';

import type { LevelFilter, RoadStressCell } from '../../models/drivesense.model';
import type { RoadStressView } from '../../utils/road-stress.util';

@Component({
  selector: 'app-road-stress-heatmap',
  imports: [DecimalPipe, OsmMap],
  templateUrl: './road-stress-heatmap.html',
  styleUrl: './road-stress-heatmap.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoadStressHeatmap {
  readonly view = input.required<RoadStressView>();
  readonly activeLevel = input<LevelFilter>('all');

  protected readonly selectedGeohash = signal<string | null>(null);

  /** Presentation colours per backend level (same meaning as the SVG legend). */
  private static readonly LEVEL_COLOURS: Readonly<Record<string, string>> = {
    low: '#22c55e',
    medium: '#f5b83d',
    high: '#ef4444',
  };

  /** Geohash precision 5 is roughly a 5 km cell, so a 2.5 km radius covers it. */
  protected readonly circles = computed<readonly MapCircle[]>(() =>
    this.view().cells.map(cell => ({
      id: cell.geohash,
      lat: cell.lat,
      lng: cell.lng,
      radiusM: 2500,
      color: RoadStressHeatmap.LEVEL_COLOURS[cell.level] ?? '#8a8f98',
      label:
        `Area ${cell.geohash}: ${cell.level} stress, ${cell.vehicles} vehicles, ` +
        `${cell.roughRoadPct}% rough road`,
    })),
  );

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

  protected focusCell(geohash: string): void {
    this.selectedGeohash.set(geohash);
  }

  protected onPointSpace(event: Event, geohash: string): void {
    event.preventDefault();
    this.toggleSelect(geohash);
  }
}

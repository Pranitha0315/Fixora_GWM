import { TestBed } from '@angular/core/testing';

import { projectRoadStress } from '../../utils/road-stress.util';
import type { RoadStressCell } from '../../models/drivesense.model';
import { RoadStressHeatmap } from './road-stress-heatmap';

const CELLS: readonly RoadStressCell[] = [
  {
    geohash: 'tc8yv',
    lat: 9.646,
    lng: 80.0464,
    vehicles: 5,
    trips: 34,
    roughRoadPct: 58.3,
    potholesPer100Km: 21.4,
    level: 'high',
  },
  {
    geohash: 'tc8ys',
    lat: 9.6021,
    lng: 80.0024,
    vehicles: 4,
    trips: 10,
    roughRoadPct: 12.0,
    potholesPer100Km: 1.5,
    level: 'low',
  },
];

describe('RoadStressHeatmap', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoadStressHeatmap],
    }).compileComponents();
  });

  it('renders keyboard-focusable heatmap points and an accessible tabular alternative', () => {
    const fixture = TestBed.createComponent(RoadStressHeatmap);
    fixture.componentRef.setInput('view', projectRoadStress(CELLS, 'all'));
    fixture.componentRef.setInput('activeLevel', 'all');
    fixture.detectChanges();

    const circles = fixture.nativeElement.querySelectorAll(
      'circle[role="button"]',
    ) as NodeListOf<SVGCircleElement>;
    expect(circles).toHaveLength(2);
    expect(circles[0].getAttribute('tabindex')).toBe('0');
    expect(circles[0].getAttribute('aria-label')).toContain('Area tc8yv');

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(
      fixture.nativeElement.querySelector('table caption')?.textContent,
    ).toContain('Aggregated road-stress areas');
  });

  it('updates live region and row highlight on keyboard activation', () => {
    const fixture = TestBed.createComponent(RoadStressHeatmap);
    fixture.componentRef.setInput('view', projectRoadStress(CELLS, 'all'));
    fixture.detectChanges();

    const circles = fixture.nativeElement.querySelectorAll(
      'circle[role="button"]',
    ) as NodeListOf<SVGCircleElement>;

    circles[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    const liveText =
      fixture.nativeElement.querySelector('[aria-live="polite"]')?.textContent ??
      '';
    expect(liveText).toContain('Selected area tc8yv');
    expect(circles[0].getAttribute('aria-pressed')).toBe('true');

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows[0].classList.contains('ds-row-selected')).toBe(true);
  });

  it('shows a truthful empty state when no cells match the active filter', () => {
    const fixture = TestBed.createComponent(RoadStressHeatmap);
    fixture.componentRef.setInput('view', projectRoadStress(CELLS, 'medium'));
    fixture.componentRef.setInput('activeLevel', 'medium');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.ds-empty')?.textContent,
    ).toContain('medium stress filter');
  });
});

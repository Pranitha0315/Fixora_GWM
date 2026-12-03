import { TestBed } from '@angular/core/testing';

import { ScoreWearCharts } from './score-wear-charts';

describe('ScoreWearCharts', () => {
  it('renders a truthful unavailable status and documents the backend dependency', async () => {
    await TestBed.configureTestingModule({
      imports: [ScoreWearCharts],
    }).compileComponents();

    const fixture = TestBed.createComponent(ScoreWearCharts);
    fixture.componentRef.setInput('unavailable', {
      title: 'Aggregated fleet score and wear charts are unavailable',
      summary:
        'Individual vehicle telemetry is not retrieved without a fleet aggregate endpoint.',
      backendDependency:
        'Only GET api/v1/manager/drivesense/road-stress is available.',
    });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain(
      'Aggregated fleet score and wear charts are unavailable',
    );
    expect(text).toContain('api/v1/manager/drivesense/road-stress');
    expect(fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
  });
});

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Alert } from '../../../../shared/components/alert/alert';

import type { AggregateAnalyticsUnavailable } from '../../models/drivesense.model';

@Component({
  selector: 'app-score-wear-charts',
  imports: [Alert],
  templateUrl: './score-wear-charts.html',
  styleUrl: './score-wear-charts.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScoreWearCharts {
  readonly unavailable = input.required<AggregateAnalyticsUnavailable>();
}

import {
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { Alert } from '../../../../shared/components/alert/alert';

import type { ResubmissionWarningView } from '../../utils/resubmission-warning.util';

@Component({
  selector: 'app-resubmission-warning',
  standalone: true,
  imports: [Alert],
  templateUrl: './resubmission-warning.html',
  styleUrl: './resubmission-warning.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResubmissionWarning {
  readonly warning = input.required<ResubmissionWarningView>();
}

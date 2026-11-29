import {
  ChangeDetectionStrategy,
  Component,
  inject,
} from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';

import { Button } from '../../../../shared/components/button/button';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { formatRupees } from '../../../billing/utils/money';
import { ReportsStateService } from '../../services/reports-state.service';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [Button, ErrorState, LoadingState],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Reports implements OnInit, OnDestroy {
  protected readonly state = inject(ReportsStateService);
  protected readonly money = formatRupees;

  ngOnInit(): void {
    this.state.load();
  }

  ngOnDestroy(): void {
    this.state.reset();
  }
}

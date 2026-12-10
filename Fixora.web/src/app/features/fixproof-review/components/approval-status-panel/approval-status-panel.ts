import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Alert } from '../../../../shared/components/alert/alert';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';

import type { ProposalDto } from '../../models/fixproof.model';
import { buildApprovalStatusView } from '../../utils/approval-status.util';

const VEHICLE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMPTY_VEHICLE_ID = '00000000-0000-0000-0000-000000000000';

@Component({
  selector: 'app-approval-status-panel',
  standalone: true,
  imports: [DatePipe, RouterLink, Alert, StatusBadge],
  templateUrl: './approval-status-panel.html',
  styleUrl: './approval-status-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalStatusPanel {
  readonly proposal = input.required<ProposalDto>();
  readonly vehicleId = input<string | null>(null);
  readonly jobStatus = input<string | null>(null);

  readonly view = computed(() => buildApprovalStatusView(this.proposal()));

  readonly vehicleLinkId = computed(() => {
    const value = this.vehicleId()?.trim() ?? '';

    if (
      !VEHICLE_ID_PATTERN.test(value) ||
      value.toLowerCase() === EMPTY_VEHICLE_ID
    ) {
      return null;
    }

    return value;
  });
}

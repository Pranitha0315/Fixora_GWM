import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Alert } from '../../../../shared/components/alert/alert';
import { Button } from '../../../../shared/components/button/button';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { Modal } from '../../../../shared/components/modal/modal';
import { AdvisorChat } from '../../components/advisor-chat';
import { InsightCard } from '../../components/insight-card';
import { AdvisorStateService } from '../../services/advisor-state.service';
import { formatTimestamp } from '../../../billing/utils/money';

@Component({
  selector: 'app-advisor',
  standalone: true,
  imports: [Alert, AdvisorChat, Button, EmptyState, ErrorState, InsightCard, LoadingState, Modal, RouterLink],
  templateUrl: './advisor.html',
  styleUrl: './advisor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Advisor implements OnInit, OnDestroy {
  protected readonly state = inject(AdvisorStateService);
  protected readonly time = formatTimestamp;
  protected readonly pendingId = signal<string | null>(null);

  ngOnInit(): void {
    this.state.load();
  }

  ngOnDestroy(): void {
    this.state.reset();
  }

  protected request(insightId: string): void {
    if (this.state.acting() !== null || this.state.unknownAction() !== null) {
      return;
    }
    this.pendingId.set(insightId);
  }

  protected pending() {
    const id = this.pendingId();
    return id === null ? null : (this.state.briefing()?.insights.find((i) => i.id === id) ?? null);
  }

  protected cancel(): void {
    this.pendingId.set(null);
  }

  protected confirm(): void {
    const id = this.pendingId();
    if (id === null) {
      return;
    }
    this.pendingId.set(null);
    this.state.act(id);
  }
}

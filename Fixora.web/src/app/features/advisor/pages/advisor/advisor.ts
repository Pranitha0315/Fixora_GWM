import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Alert } from '../../../../shared/components/alert/alert';
import { BrainCircuitIcon } from '../../../../shared/components/brain-circuit-icon/brain-circuit-icon';
import { Button } from '../../../../shared/components/button/button';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { Modal } from '../../../../shared/components/modal/modal';
import { AdvisorChat } from '../../components/advisor-chat';
import { InsightCard } from '../../components/insight-card';
import { AdvisorStateService } from '../../services/advisor-state.service';
import { formatTimestamp } from '../../../billing/utils/money';

export type AdvisorTab = 'chat' | 'briefing' | 'actions';
const ADVISOR_TABS: readonly { id: AdvisorTab; label: string }[] = [
  { id: 'chat', label: 'Advisor Chat' },
  { id: 'briefing', label: 'Weekly Briefing' },
  { id: 'actions', label: 'Quick Actions' },
];

@Component({
  selector: 'app-advisor',
  standalone: true,
  imports: [Alert, AdvisorChat, BrainCircuitIcon, Button, EmptyState, ErrorState, InsightCard, LoadingState, Modal, RouterLink],
  templateUrl: './advisor.html',
  styleUrl: './advisor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Advisor implements OnInit, OnDestroy {
  protected readonly state = inject(AdvisorStateService);
  protected readonly time = formatTimestamp;
  protected readonly pendingId = signal<string | null>(null);
  protected readonly tabs = ADVISOR_TABS;
  protected readonly tab = signal<AdvisorTab>('chat');
  protected readonly severityFilter = signal<string>('All');

  /** Filter options come only from the severities present in the loaded insights. */
  protected readonly filters = computed(() => {
    const insights = this.state.briefing()?.insights ?? [];
    const order = ['High', 'Medium', 'Low'];
    const present = [...new Set(insights.map((i) => i.severity))].sort(
      (a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99),
    );
    return [
      { value: 'All', label: 'All', count: insights.length },
      ...present.map((value) => ({
        value,
        label: value,
        count: insights.filter((i) => i.severity === value).length,
      })),
    ];
  });

  protected readonly shown = computed(() => {
    const insights = this.state.briefing()?.insights ?? [];
    const f = this.severityFilter();
    return f === 'All' ? insights : insights.filter((i) => i.severity === f);
  });

  protected readonly highCount = computed(
    () => (this.state.briefing()?.insights ?? []).filter((i) => i.severity === 'High').length,
  );

  ngOnInit(): void {
    this.state.load();
  }

  ngOnDestroy(): void {
    this.state.reset();
  }

  protected onTabKey(event: KeyboardEvent): void {
    const i = ADVISOR_TABS.findIndex((x) => x.id === this.tab());
    let next = i;
    if (event.key === 'ArrowRight') next = (i + 1) % ADVISOR_TABS.length;
    else if (event.key === 'ArrowLeft') next = (i + ADVISOR_TABS.length - 1) % ADVISOR_TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ADVISOR_TABS.length - 1;
    else return;
    event.preventDefault();
    this.tab.set(ADVISOR_TABS[next].id);
    (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus();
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

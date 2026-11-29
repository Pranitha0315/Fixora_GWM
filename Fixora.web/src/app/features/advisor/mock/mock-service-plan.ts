import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../shared/components/button/button';
import { formatRupees } from '../../billing/utils/money';
import { MockBanner } from './mock-banner';
import { MOCK_SERVICE_PLANS } from './mock-data';

/** Demonstration service-plan screen. No services, no HTTP, no submit path. */
@Component({
  selector: 'app-mock-service-plan',
  standalone: true,
  imports: [MockBanner, RouterLink, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mock-page" aria-labelledby="mock-plan-heading">
      <app-mock-banner />
      <h1 id="mock-plan-heading" class="title">Service plan offer (demo)</h1>
      <p class="muted">An example of a service-plan offer for returning customers. No plan, subscription or contract can be created from this screen.</p>
      <div class="plans">
        @for (plan of plans; track plan.name) {
          <article class="plan">
            <h2 class="plan-name">{{ plan.name }}</h2>
            <p class="muted">{{ plan.visitsPerYear }} visits per year · {{ money(plan.illustrativePrice) }} (illustrative)</p>
            <ul>@for (item of plan.includes; track item) {<li>{{ item }}</li>}</ul>
            <fx-button variant="outline" [disabled]="true">Offer to customers (not available in demo)</fx-button>
          </article>
        }
      </div>
      <a routerLink="/advisor">Back to Smart Advisor</a>
    </section>
  `,
  styles: [
    `
      .mock-page { padding: 1.5rem; max-width: 900px; margin: 0 auto; display: flex; flex-direction: column; gap: 0.75rem; align-items: flex-start; }
      .title { margin: 0; font-size: 1.5rem; }
      .muted { margin: 0; font-size: 0.875rem; color: var(--fx-text-secondary, #6b7280); }
      .plans { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: 1rem; width: 100%; }
      .plan { padding: 1rem; border: 1px dashed var(--fx-border, #d1d5db); border-radius: 0.5rem; display: flex; flex-direction: column; gap: 0.5rem; }
      .plan-name { margin: 0; font-size: 1.0625rem; }
    `,
  ],
})
export class MockServicePlan {
  protected readonly plans = MOCK_SERVICE_PLANS;
  protected readonly money = formatRupees;
}

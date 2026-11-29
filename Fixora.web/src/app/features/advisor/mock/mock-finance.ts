import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../shared/components/button/button';
import { formatRupees } from '../../billing/utils/money';
import { MockBanner } from './mock-banner';
import { MOCK_FINANCE_SCENARIO } from './mock-data';

/** Demonstration instalment screen. Has no services, no HTTP and no submit path. */
@Component({
  selector: 'app-mock-finance',
  standalone: true,
  imports: [MockBanner, RouterLink, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mock-page" aria-labelledby="mock-finance-heading">
      <app-mock-banner />
      <h1 id="mock-finance-heading" class="title">Finance and instalments (demo)</h1>
      <p class="muted">An example of how an instalment arrangement for an unpaid invoice could look. The instalment partner is not connected.</p>
      <h2 class="sub">{{ scenario.invoiceLabel }} — total {{ money(scenario.total) }}</h2>
      <table class="grid">
        <caption class="visually-hidden">Example instalment schedule</caption>
        <thead><tr><th scope="col">Step</th><th scope="col">Amount</th><th scope="col">Due</th></tr></thead>
        <tbody>
          @for (i of scenario.instalments; track i.label) {
            <tr><td>{{ i.label }}</td><td>{{ money(i.amount) }}</td><td>In {{ i.dueInDays }} days</td></tr>
          }
        </tbody>
      </table>
      <fx-button variant="outline" [disabled]="true">Arrange instalments (not available in demo)</fx-button>
      <a routerLink="/advisor">Back to Smart Advisor</a>
    </section>
  `,
  styles: [
    `
      .mock-page { padding: 1.5rem; max-width: 800px; margin: 0 auto; display: flex; flex-direction: column; gap: 0.75rem; align-items: flex-start; }
      .title { margin: 0; font-size: 1.5rem; }
      .sub { margin: 0; font-size: 1.0625rem; }
      .muted { margin: 0; font-size: 0.875rem; color: var(--fx-text-secondary, #6b7280); }
      .grid { border-collapse: collapse; th, td { text-align: left; padding: 0.375rem 1rem 0.375rem 0; border-bottom: 1px solid var(--fx-border, #e5e7eb); } }
      .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    `,
  ],
})
export class MockFinance {
  protected readonly scenario = MOCK_FINANCE_SCENARIO;
  protected readonly money = formatRupees;
}

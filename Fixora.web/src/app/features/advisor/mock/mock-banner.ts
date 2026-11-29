import { ChangeDetectionStrategy, Component } from '@angular/core';

import { MOCK_LABEL } from './mock-data';

/** Persistent, always-visible demonstration label. */
@Component({
  selector: 'app-mock-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mock-banner" role="note" data-testid="mock-banner">
      <strong>{{ label }}</strong>
      <span>Illustrative values only. No real transactions, subscriptions, payments or records exist behind this screen.</span>
    </div>
  `,
  styles: [
    `
      .mock-banner { display: flex; flex-direction: column; gap: 0.125rem; padding: 0.625rem 0.875rem; border: 2px dashed var(--fx-warning, #f59e0b); border-radius: 0.5rem; background: var(--fx-warning-surface, #fffbeb); font-size: 0.875rem; }
    `,
  ],
})
export class MockBanner {
  protected readonly label = MOCK_LABEL;
}

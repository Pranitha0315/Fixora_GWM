import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../shared/components/button/button';
import { StatusBadge } from '../../../shared/components/status-badge/status-badge';
import type { Insight } from '../models/advisor.model';
import {
  actionLinkFor,
  EVIDENCE_LABELS,
  HIDDEN_EVIDENCE_KEYS,
  INSIGHT_TYPE_LABELS,
  isKnownInsightType,
  restrictionReason,
} from '../utils/advisor-actions';

/**
 * Presentational insight + evidence card. All backend text is rendered with
 * interpolation only. Links come solely from the internal allowlist; the
 * execute button only emits a request — the page asks for confirmation.
 */
@Component({
  selector: 'app-insight-card',
  standalone: true,
  imports: [Button, RouterLink, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="insight" [attr.data-detector]="insight().detector">
      <header class="insight-head">
        <div>
          <span class="insight-type">{{ typeLabel() }}</span>
          <h3 class="insight-title">{{ insight().title }}</h3>
        </div>
        <span class="badges">
          <fx-status-badge [label]="insight().severity" [tone]="severityTone()" size="sm" />
          <fx-status-badge [label]="insight().status" tone="neutral" size="sm" />
        </span>
      </header>

      @if (!known()) {
        <p class="muted" data-testid="unknown-type">
          This insight type is not recognised by the web app; details are shown as received.
        </p>
      }
      <p class="narrative">{{ insight().narrative }}</p>

      <section class="evidence" aria-label="Evidence">
        <h4>Evidence</h4>
        @if (evidenceRows().length === 0) {
          <p class="muted" data-testid="no-evidence">No evidence was provided for this insight.</p>
        } @else {
          <dl class="evidence-grid">
            @for (row of evidenceRows(); track row.key) {
              <dt>{{ row.label }}</dt>
              <dd>{{ row.value }}</dd>
            }
          </dl>
        }
        <p class="muted">Sample size: {{ insight().sampleSize }} · Estimated impact: Rs {{ insight().rupeeImpact }}</p>
      </section>

      <footer class="insight-actions">
        @if (link(); as l) {
          <a class="action-link" [routerLink]="l.route">{{ l.label }}</a>
        }
        @if (insight().status === 'Open') {
          @if (executable()) {
            <fx-button variant="primary" size="sm" [disabled]="busy()" [loading]="acting()" (pressed)="execute.emit(insight().id)">
              {{ insight().actionLabel || 'Run action' }}
            </fx-button>
          } @else if (insight().actionType !== 'ViewBreakdown') {
            <fx-button variant="outline" size="sm" [disabled]="true">{{ insight().actionLabel || 'Action' }}</fx-button>
            <p class="restricted" data-testid="action-restricted">{{ reason() }}</p>
          }
        } @else {
          <p class="muted">This insight is {{ insight().status.toLowerCase() }}; no further action is available.</p>
        }
      </footer>
    </article>
  `,
  styles: [
    `
      .insight { padding: 1rem; background: var(--fx-surface, #fff); border: 1px solid var(--fx-border, #e5e7eb); border-radius: 0.5rem; display: flex; flex-direction: column; gap: 0.5rem; }
      .insight-head { display: flex; justify-content: space-between; gap: 0.5rem; align-items: flex-start; }
      .insight-type { font-size: 0.75rem; color: var(--fx-text-secondary, #6b7280); text-transform: uppercase; }
      .insight-title { margin: 0.125rem 0 0; font-size: 1.0625rem; }
      .badges { display: inline-flex; gap: 0.25rem; }
      .narrative { margin: 0; overflow-wrap: anywhere; }
      .muted { margin: 0; font-size: 0.8125rem; color: var(--fx-text-secondary, #6b7280); }
      .evidence h4 { margin: 0 0 0.25rem; font-size: 0.875rem; }
      .evidence-grid { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; margin: 0 0 0.5rem; }
      .evidence-grid dt { color: var(--fx-text-secondary, #6b7280); font-size: 0.8125rem; }
      .evidence-grid dd { margin: 0; overflow-wrap: anywhere; }
      .insight-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
      .action-link { font-size: 0.875rem; }
      .restricted { margin: 0; flex-basis: 100%; padding: 0.5rem 0.75rem; border-radius: 0.375rem; font-size: 0.8125rem; background: var(--fx-warning-surface, #fffbeb); border: 1px solid var(--fx-warning, #f59e0b); }
    `,
  ],
})
export class InsightCard {
  readonly insight = input.required<Insight>();
  readonly executable = input(false);
  readonly busy = input(false);
  readonly acting = input(false);
  readonly execute = output<string>();

  protected readonly known = computed(() => isKnownInsightType(this.insight().detector));
  protected readonly typeLabel = computed(() => {
    const detector = this.insight().detector;
    return isKnownInsightType(detector) ? INSIGHT_TYPE_LABELS[detector] : 'Unrecognised insight';
  });
  protected readonly severityTone = computed(() => {
    switch (this.insight().severity) {
      case 'High':
        return 'danger' as const;
      case 'Medium':
        return 'warning' as const;
      default:
        return 'info' as const;
    }
  });
  protected readonly link = computed(() => actionLinkFor(this.insight().actionType));
  protected readonly reason = computed(() => restrictionReason(this.insight().actionType));
  protected readonly evidenceRows = computed(() =>
    Object.entries(this.insight().evidence)
      .filter(([key]) => !HIDDEN_EVIDENCE_KEYS.includes(key))
      .map(([key, value]) => ({ key, label: EVIDENCE_LABELS[key] ?? key, value })),
  );
}

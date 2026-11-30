import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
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

/** Icon outlines for the seven known detectors (outline style, 24x24). */
const ICON_PATHS: Readonly<Record<string, string>> = {
  IdleSlot: 'M3 5h18v16H3zM7 3v4M17 3v4M3 10h18',
  ComebackSpike: 'M14.7 6.3a4.5 4.5 0 0 0-5.9 5.6L3.5 17.2a2 2 0 0 0 2.8 2.8l5.3-5.3a4.5 4.5 0 0 0 5.6-5.9l-2.7 2.7-2.3-.5-.5-2.3z',
  StockOut: 'M12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8',
  RevenueDrop: 'M3 7l6 6 4-4 8 8M21 11v6h-6',
  ChurnRisk: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M17 8l5 5M22 8l-5 5',
  UnpaidInvoice: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  NoShow: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M18 9l3 3-3 3',
  default: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16h.01',
};

/**
 * Presentational, expandable insight + evidence card. All backend text is
 * rendered with interpolation only. Links come solely from the internal
 * allowlist; the execute button only emits a request — the page asks for
 * confirmation. The body stays in the DOM (hidden when collapsed).
 */
@Component({
  selector: 'app-insight-card',
  standalone: true,
  imports: [Button, RouterLink, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="insight" [class.insight--open]="open()" [attr.data-detector]="insight().detector">
      <button type="button" class="insight-toggle" [attr.aria-expanded]="open()" [attr.aria-controls]="bodyId()" (click)="open.set(!open())">
        <span class="ws-icon ws-icon--sm" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="iconPath()" /></svg>
        </span>
        <span class="insight-main">
          <span class="insight-line">
            <span class="insight-title">{{ insight().title }}</span>
            <fx-status-badge [label]="insight().severity + ' priority'" [tone]="severityTone()" size="sm" />
            <fx-status-badge [label]="typeLabel()" tone="info" size="sm" />
            <fx-status-badge [label]="insight().status" tone="neutral" size="sm" />
          </span>
          <span class="narrative">{{ insight().narrative }}</span>
        </span>
        <span class="impact"><span class="impact-label">Estimated impact</span><strong>Rs {{ insight().rupeeImpact }}</strong></span>
        <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      <div class="insight-body" [id]="bodyId()" [hidden]="!open()">
        @if (!known()) {
          <p class="muted" data-testid="unknown-type">
            This insight type is not recognised by the web app; details are shown as received.
          </p>
        }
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
      </div>
    </article>
  `,
  styles: [
    `
      .insight { background: var(--fx-surface); border: 1px solid var(--fx-border); border-radius: 14px; overflow: hidden; }
      .insight--open { border-color: color-mix(in srgb, var(--fx-primary) 70%, var(--fx-border)); }
      .insight-toggle { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .insight-toggle:hover { background: var(--fx-surface-hover); }
      .insight-toggle:focus-visible { outline: 2px solid var(--fx-primary); outline-offset: -3px; }
      .insight-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
      .insight-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
      .insight-title { font-size: 16px; font-weight: 700; color: var(--fx-text-primary); }
      .narrative { font-size: 13.5px; color: var(--fx-text-secondary); overflow-wrap: anywhere; }
      .impact { display: flex; flex-direction: column; align-items: flex-end; flex: 0 0 auto; padding-left: 12px; border-left: 1px solid var(--fx-border); }
      .impact-label { font-size: 12px; color: var(--fx-text-secondary); }
      .impact strong { font-size: 18px; color: var(--fx-primary); }
      .chev { width: 20px; height: 20px; flex: 0 0 auto; color: var(--fx-text-secondary); transition: transform .15s; }
      .insight--open .chev { transform: rotate(180deg); }
      .insight-body { padding: 0 14px 14px; display: flex; flex-direction: column; gap: 10px; }
      .insight-body[hidden] { display: none; }
      .muted { margin: 0; font-size: 13px; color: var(--fx-text-secondary); }
      .evidence { padding: 10px 12px; border-radius: 10px; background: var(--fx-surface-muted); }
      .evidence h4 { margin: 0 0 6px; font-size: 14px; }
      .evidence-grid { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0 0 6px; font-size: 13.5px; }
      .evidence-grid dt { color: var(--fx-text-secondary); }
      .evidence-grid dd { margin: 0; overflow-wrap: anywhere; }
      .insight-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .action-link { font-size: 14px; color: var(--fx-primary); font-weight: 600; }
      .restricted { margin: 0; flex-basis: 100%; padding: 8px 12px; border-radius: 10px; font-size: 13px; background: var(--fx-warning-surface); border: 1px solid var(--fx-warning); color: var(--fx-text-primary); }
      @media (max-width: 640px) { .insight-toggle { flex-wrap: wrap; } .impact { align-items: flex-start; border-left: 0; padding-left: 0; } }
      @media (prefers-reduced-motion: reduce) { .chev { transition: none; } }
    `,
  ],
})
export class InsightCard {
  readonly insight = input.required<Insight>();
  readonly executable = input(false);
  readonly busy = input(false);
  readonly acting = input(false);
  /** Standalone cards start open; the page opens only the first insight. */
  readonly startOpen = input(true);
  readonly execute = output<string>();

  protected readonly open = linkedSignal(() => this.startOpen());
  protected readonly bodyId = computed(() => `insight-body-${this.insight().id}`);
  protected readonly iconPath = computed(() => ICON_PATHS[this.insight().detector] ?? ICON_PATHS['default']);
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

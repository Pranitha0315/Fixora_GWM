import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { Button } from '../../../shared/components/button/button';
import { AdvisorStateService, CHAT_MAX_LENGTH } from '../services/advisor-state.service';

/** Advisor chat. Answers are untrusted text, rendered by interpolation only. */
@Component({
  selector: 'app-advisor-chat',
  standalone: true,
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="chat" aria-labelledby="chat-heading">
      <h2 id="chat-heading" class="chat-title">Ask the advisor</h2>
      <p class="muted">
        Answers come from the garage backend (revenue, a mechanic, stock or idle slots). They are not
        stored, and this conversation is kept only while this page is open.
      </p>

      <ol class="log" aria-live="polite" aria-label="Conversation">
        @for (m of state.messages(); track m.id) {
          <li class="msg msg--{{ m.role }}">
            <span class="who">{{ m.role === 'manager' ? 'You' : 'Advisor' }}</span>
            <span class="text">{{ m.text }}</span>
          </li>
        }
        @if (state.sending()) {
          <li class="muted" role="status">Waiting for the advisor...</li>
        }
      </ol>

      @if (state.chatError(); as error) {
        <p class="error" role="alert" data-testid="chat-error">{{ error }}</p>
      }

      <form class="row" (submit)="submit($event)">
        <label class="visually-hidden" for="advisor-question">Your question</label>
        <input
          id="advisor-question"
          type="text"
          autocomplete="off"
          [maxLength]="maxLength"
          [value]="draft()"
          [disabled]="state.sending()"
          (input)="onInput($event)"
          placeholder="e.g. How is revenue this week?"
        />
        <fx-button type="submit" variant="primary" [loading]="state.sending()" loadingText="Sending..." [disabled]="state.sending() || draft().trim() === ''">Send</fx-button>
      </form>
      @if (hint(); as h) {
        <p class="muted" data-testid="chat-hint">{{ h }}</p>
      }
    </section>
  `,
  styles: [
    `
      .chat { padding: 1rem; background: var(--fx-surface, #fff); border: 1px solid var(--fx-border, #e5e7eb); border-radius: 0.5rem; display: flex; flex-direction: column; gap: 0.5rem; }
      .chat-title { margin: 0; font-size: 1.0625rem; }
      .muted { margin: 0; font-size: 0.8125rem; color: var(--fx-text-secondary, #6b7280); }
      .error { margin: 0; color: var(--fx-danger, #dc2626); font-size: 0.875rem; }
      .log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; max-height: 18rem; overflow-y: auto; }
      .msg { display: flex; flex-direction: column; padding: 0.5rem 0.75rem; border-radius: 0.5rem; background: var(--fx-surface-muted, #f3f4f6); }
      .msg--manager { align-self: flex-end; }
      .who { font-size: 0.75rem; color: var(--fx-text-secondary, #6b7280); }
      .text { white-space: pre-wrap; overflow-wrap: anywhere; }
      .row { display: flex; gap: 0.5rem; }
      .row input { flex: 1; font: inherit; padding: 0.5rem 0.625rem; border: 1px solid var(--fx-border, #d1d5db); border-radius: 0.375rem; background: var(--fx-surface, #fff); color: inherit; }
      .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    `,
  ],
})
export class AdvisorChat {
  protected readonly state = inject(AdvisorStateService);
  protected readonly maxLength = CHAT_MAX_LENGTH;
  protected readonly draft = signal('');
  protected readonly hint = signal<string | null>(null);

  protected onInput(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
    this.hint.set(null);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const result = this.state.ask(this.draft());
    if (result === 'started') {
      this.draft.set('');
      this.hint.set(null);
    } else if (result === 'empty') {
      this.hint.set('Enter a question first.');
    } else if (result === 'too-long') {
      this.hint.set(`Questions are limited to ${CHAT_MAX_LENGTH} characters in this app.`);
    }
  }
}

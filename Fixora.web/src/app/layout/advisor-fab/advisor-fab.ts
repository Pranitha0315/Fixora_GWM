import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';

import { SessionService } from '../../core/auth/session.service';
import { AdvisorChat } from '../../features/advisor/components/advisor-chat';
import { AdvisorApiService } from '../../features/advisor/services/advisor-api.service';
import { AdvisorStateService } from '../../features/advisor/services/advisor-state.service';
import { BrainCircuitIcon } from '../../shared/components/brain-circuit-icon/brain-circuit-icon';

/** Delay before the greeting bubble appears, and how long it stays. */
const GREETING_DELAY_MS = 1500;
const GREETING_VISIBLE_MS = 9000;

/**
 * Floating Smart Advisor assistant on every manager page (it replaces the sidebar link).
 * It uses the same brain-circuit mark the Smart Advisor has always used.
 * Shortly after the portal opens it shows one greeting bubble with a live tip from
 * this week's advisor briefing; clicking the bot (or the bubble) opens the chat panel.
 * The conversation stays while the manager moves between pages (memory only).
 * Hidden on the Smart Advisor page itself, which already shows the full chat.
 */
@Component({
  selector: 'app-advisor-fab',
  standalone: true,
  imports: [AdvisorChat, BrainCircuitIcon, RouterLink],
  providers: [AdvisorStateService],
  templateUrl: './advisor-fab.html',
  styleUrl: './advisor-fab.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdvisorFab {
  private readonly router = inject(Router);
  private readonly api = inject(AdvisorApiService);
  private readonly session = inject(SessionService);
  protected readonly state = inject(AdvisorStateService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** The Advisor page already has the chat, so the assistant is not shown there. */
  protected readonly hidden = computed(() => /^\/advisor(\/|\?|#|$)/.test(this.url() ?? ''));
  protected readonly open = signal(false);
  protected readonly panelVisible = computed(() => this.open() && !this.hidden());

  /** Greeting bubble: shown once per portal visit, never while the chat is open. */
  private readonly greetingText = signal<{ hello: string; tip: string } | null>(null);
  protected readonly greeting = computed(() => (this.open() || this.hidden() ? null : this.greetingText()));

  /** Advisor answers already seen; a red dot shows when a newer one arrives while the panel is closed. */
  private readonly seen = signal(0);
  private readonly answers = computed(() => this.state.messages().filter((m) => m.role === 'advisor').length);
  protected readonly unseen = computed(() => !this.open() && this.answers() > this.seen());

  private tip: string | null = null;
  private readonly timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    const briefing = this.api.getBriefing().subscribe({
      next: (b) => {
        this.tip = b.insights[0]?.title?.trim() || null;
      },
      error: () => {
        this.tip = null;
      },
    });

    this.later(GREETING_DELAY_MS, () => {
      if (this.open()) {
        return;
      }
      this.greetingText.set(this.buildGreeting());
      this.later(GREETING_VISIBLE_MS, () => this.greetingText.set(null));
    });

    inject(DestroyRef).onDestroy(() => {
      briefing.unsubscribe();
      this.timers.forEach((t) => clearTimeout(t));
    });
  }

  toggle(): void {
    this.open.update((value) => !value);
    this.seen.set(this.answers());
    this.greetingText.set(null);
  }

  close(): void {
    if (this.open()) {
      this.seen.set(this.answers());
    }
    this.open.set(false);
  }

  dismissGreeting(event: Event): void {
    event.stopPropagation();
    this.greetingText.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.greetingText.set(null);
    this.close();
  }

  private buildGreeting(): { hello: string; tip: string } {
    const first = this.session.user()?.displayName?.trim().split(/\s+/)[0];
    return {
      hello: first ? `Hi ${first}!` : 'Hi there!',
      tip: this.tip ? `This week: ${this.tip}. Ask me about it.` : "Ask me about today's bookings, jobs or stock.",
    };
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }
}

import { effect, inject, Injectable, InjectionToken, signal, untracked } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { finalize } from 'rxjs';
import type { Subscription } from 'rxjs';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import { MANAGER_PORTAL_ROLES } from '../../../core/models/auth-role.model';
import type { AuthSession } from '../../../core/models/auth-session.model';
import type { Briefing, ChatMessage, Insight } from '../models/advisor.model';
import { EXECUTABLE_ACTIONS, restrictionReason } from '../utils/advisor-actions';
import { AdvisorApiService } from './advisor-api.service';

/** Actions that may be executed; overridable in tests only. */
export const ADVISOR_EXECUTABLE_ACTIONS = new InjectionToken<readonly string[]>(
  'FIXORA_ADVISOR_EXECUTABLE_ACTIONS',
  { providedIn: 'root', factory: () => EXECUTABLE_ACTIONS },
);

export const CHAT_MAX_LENGTH = 500;

export type AdvisorLoadError = 'failed' | 'restricted';
export type ActResult = 'started' | 'blocked' | 'restricted' | 'invalid';
export type ChatResult = 'started' | 'blocked' | 'empty' | 'too-long';

export interface AdvisorNotice {
  readonly tone: 'success' | 'error' | 'warning' | 'info';
  readonly message: string;
}

export interface UnknownAction {
  readonly insightId: string;
  readonly checking: boolean;
}

const DEFINITE = new Set([400, 401, 403, 404, 409, 422, 429]);

/**
 * Route-scoped, session-bound Smart Advisor state. Chat history is kept in
 * memory only for the current page session and is never persisted.
 */
@Injectable()
export class AdvisorStateService implements OnDestroy {
  private readonly api = inject(AdvisorApiService);
  private readonly sessionService = inject(SessionService);
  private readonly executable = inject(ADVISOR_EXECUTABLE_ACTIONS);

  private bound: AuthSession | null = this.sessionService.isAuthenticated()
    ? this.sessionService.session()
    : null;
  private epoch = 0;
  private loadSeq = 0;
  private loadSub: Subscription | null = null;
  private actSub: Subscription | null = null;
  private chatSub: Subscription | null = null;
  private checkSub: Subscription | null = null;
  private messageId = 0;
  private destroyed = false;

  readonly briefing = signal<Briefing | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal<AdvisorLoadError | null>(null);
  readonly acting = signal<string | null>(null);
  readonly notice = signal<AdvisorNotice | null>(null);
  readonly unknownAction = signal<UnknownAction | null>(null);
  readonly messages = signal<readonly ChatMessage[]>([]);
  readonly sending = signal(false);
  readonly chatError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const session = this.sessionService.session();
      untracked(() => {
        if (this.bound === null) {
          if (session !== null && this.sessionService.isAuthenticated()) {
            this.bound = session;
          }
          return;
        }
        if (!this.isSessionValid()) {
          this.reset();
        }
      });
    });
  }

  isSessionValid(): boolean {
    return (
      !this.destroyed &&
      this.bound !== null &&
      this.sessionService.isAuthenticated() &&
      this.sessionService.session() === this.bound &&
      this.sessionService.hasAnyRole(MANAGER_PORTAL_ROLES)
    );
  }

  private stale(epoch: number): boolean {
    return epoch !== this.epoch || !this.isSessionValid();
  }

  reset(): void {
    this.epoch += 1;
    this.loadSeq += 1;
    for (const s of [this.loadSub, this.actSub, this.chatSub, this.checkSub]) {
      s?.unsubscribe();
    }
    this.loadSub = this.actSub = this.chatSub = this.checkSub = null;
    this.bound = null;
    this.briefing.set(null);
    this.loading.set(false);
    this.loadError.set(null);
    this.acting.set(null);
    this.notice.set(null);
    this.unknownAction.set(null);
    this.messages.set([]);
    this.sending.set(false);
    this.chatError.set(null);
  }

  ngOnDestroy(): void {
    this.reset();
    this.destroyed = true;
  }

  isExecutable(actionType: string): boolean {
    return this.executable.includes(actionType);
  }

  // ---------------------------------------------------------------- briefing

  load(): void {
    if (!this.isSessionValid()) {
      this.reset();
      return;
    }
    const epoch = this.epoch;
    const seq = ++this.loadSeq;
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(null);
    this.loadSub = this.api
      .getBriefing()
      .pipe(
        finalize(() => {
          if (seq === this.loadSeq && epoch === this.epoch) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: (briefing) => {
          if (this.stale(epoch) || seq !== this.loadSeq) {
            return;
          }
          this.briefing.set(briefing);
        },
        error: (error: unknown) => {
          if (this.stale(epoch) || seq !== this.loadSeq) {
            return;
          }
          this.briefing.set(null);
          this.loadError.set(
            error instanceof ApiError && error.status === 403 ? 'restricted' : 'failed',
          );
        },
      });
  }

  // ------------------------------------------------------------------ action

  act(insightId: string): ActResult {
    if (!this.isSessionValid()) {
      this.reset();
      return 'blocked';
    }
    const insight = this.briefing()?.insights.find((i) => i.id === insightId);
    if (insight === undefined || insight.status !== 'Open') {
      return 'invalid';
    }
    if (!this.isExecutable(insight.actionType)) {
      this.notice.set({ tone: 'warning', message: restrictionReason(insight.actionType) });
      return 'restricted';
    }
    if (this.acting() !== null || this.unknownAction() !== null) {
      return 'blocked';
    }

    const epoch = this.epoch;
    this.acting.set(insightId);
    this.notice.set(null);
    this.actSub = this.api.act(insightId, insight.actionType).subscribe({
      next: (result) => {
        if (this.stale(epoch)) {
          return;
        }
        this.acting.set(null);
        this.notice.set({ tone: 'success', message: `Server response: ${result.result}` });
        this.load();
      },
      error: (error: unknown) => {
        if (this.stale(epoch)) {
          return;
        }
        this.acting.set(null);
        if (error instanceof ApiError && DEFINITE.has(error.status)) {
          this.notice.set({
            tone: 'error',
            message:
              error.status === 409
                ? 'This insight was already handled. No new action was recorded.'
                : 'The server rejected the action. Nothing was changed.',
          });
          this.load();
          return;
        }
        this.unknownAction.set({ insightId, checking: false });
        this.notice.set({
          tone: 'warning',
          message: 'The action outcome is unknown. Checking the server record — do not repeat it yet.',
        });
        this.checkUnknownAction();
      },
    });
    return 'started';
  }

  /** Reconciles via the authoritative briefing: an Actioned insight means it was recorded. */
  checkUnknownAction(): void {
    const unknown = this.unknownAction();
    if (unknown === null || unknown.checking || !this.isSessionValid()) {
      return;
    }
    const epoch = this.epoch;
    this.unknownAction.set({ ...unknown, checking: true });
    this.checkSub?.unsubscribe();
    this.checkSub = this.api.getBriefing().subscribe({
      next: (briefing) => {
        if (this.stale(epoch) || this.unknownAction() === null) {
          return;
        }
        const found = briefing.insights.find((i: Insight) => i.id === unknown.insightId);
        if (found === undefined) {
          this.unknownAction.set({ ...unknown, checking: false });
          this.notice.set({
            tone: 'warning',
            message: 'The insight is no longer in the latest briefing, so the outcome is still unknown.',
          });
          return;
        }
        this.briefing.set(briefing);
        this.unknownAction.set(null);
        this.notice.set(
          found.status === 'Open'
            ? { tone: 'info', message: 'The server shows the insight is still open, so the action was not recorded.' }
            : { tone: 'success', message: `The server shows the insight is now ${found.status.toLowerCase()}.` },
        );
      },
      error: () => {
        if (this.stale(epoch)) {
          return;
        }
        this.unknownAction.set({ ...unknown, checking: false });
        this.notice.set({ tone: 'warning', message: 'The outcome is still unknown. Try checking again.' });
      },
    });
  }

  dismissUnknownAction(): void {
    this.checkSub?.unsubscribe();
    this.unknownAction.set(null);
    this.notice.set(null);
    this.load();
  }

  dismissNotice(): void {
    this.notice.set(null);
  }

  // -------------------------------------------------------------------- chat

  ask(question: string): ChatResult {
    if (!this.isSessionValid()) {
      this.reset();
      return 'blocked';
    }
    const text = question.trim();
    if (text === '') {
      return 'empty';
    }
    if (text.length > CHAT_MAX_LENGTH) {
      return 'too-long';
    }
    if (this.sending()) {
      return 'blocked';
    }
    const epoch = this.epoch;
    this.sending.set(true);
    this.chatError.set(null);
    this.messages.update((list) => [...list, { id: ++this.messageId, role: 'manager', text }]);
    this.chatSub = this.api
      .ask(text)
      .pipe(
        finalize(() => {
          if (epoch === this.epoch) {
            this.sending.set(false);
          }
        }),
      )
      .subscribe({
        next: (answer) => {
          if (this.stale(epoch)) {
            return;
          }
          this.messages.update((list) => [
            ...list,
            { id: ++this.messageId, role: 'advisor', text: answer.answer, intent: answer.intent },
          ]);
        },
        error: (error: unknown) => {
          if (this.stale(epoch)) {
            return;
          }
          this.chatError.set(
            error instanceof ApiError && error.status === 403
              ? 'You are not permitted to use the advisor chat.'
              : 'The advisor could not answer. Your question was not answered; you can send it again.',
          );
        },
      });
    return 'started';
  }
}

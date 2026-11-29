import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../../core/auth/session.service';
import { ApiError } from '../../../core/models/api-error.model';
import { briefing, I1, insight, makeSession } from '../testing/advisor.fixtures';
import { AdvisorApiService } from './advisor-api.service';
import { ADVISOR_EXECUTABLE_ACTIONS, AdvisorStateService, CHAT_MAX_LENGTH } from './advisor-state.service';

type Call = { subject: Subject<unknown>; args: unknown[]; unsubscribed: boolean };

function makeApi() {
  const calls: Record<string, Call[]> = { getBriefing: [], ask: [], act: [] };
  const make = (name: string) =>
    vi.fn((...args: unknown[]) => {
      const call: Call = { subject: new Subject<unknown>(), args, unsubscribed: false };
      calls[name].push(call);
      return new Observable<unknown>((s) => {
        const inner = call.subject.subscribe(s);
        return () => {
          call.unsubscribed = true;
          inner.unsubscribe();
        };
      });
    });
  return { calls, api: { getBriefing: make('getBriefing'), ask: make('ask'), act: make('act') } };
}

describe('AdvisorStateService', () => {
  let fake: ReturnType<typeof makeApi>;
  let state: AdvisorStateService;
  let session: SessionService;
  const last = (n: string) => fake.calls[n][fake.calls[n].length - 1];

  function setup(executable: readonly string[] = ['ReviewMechanic']) {
    fake = makeApi();
    TestBed.configureTestingModule({
      providers: [
        AdvisorStateService,
        { provide: AdvisorApiService, useValue: fake.api },
        { provide: ADVISOR_EXECUTABLE_ACTIONS, useValue: executable },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSession(makeSession());
    state = TestBed.inject(AdvisorStateService);
    TestBed.tick();
  }
  const settle = (b = briefing()) => {
    state.load();
    last('getBriefing').subject.next(b);
    last('getBriefing').subject.complete();
  };

  beforeEach(() => TestBed.resetTestingModule());

  it('loads the briefing', () => {
    setup();
    state.load();
    expect(state.loading()).toBe(true);
    settle();
    expect(state.briefing()?.insights).toHaveLength(1);
    expect(state.loading()).toBe(false);
  });

  it('handles error and 403 states', () => {
    setup();
    state.load();
    last('getBriefing').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
    expect(state.loadError()).toBe('failed');
    state.load();
    last('getBriefing').subject.error(new ApiError(403, 'FORBIDDEN', 'x'));
    expect(state.loadError()).toBe('restricted');
  });

  it('drops stale briefing responses', () => {
    setup();
    state.load();
    const first = last('getBriefing');
    state.load();
    expect(first.unsubscribed).toBe(true);
    first.subject.next(briefing());
    expect(state.briefing()).toBeNull();
  });

  describe('actions', () => {
    it('restricts every non-allowlisted action without calling the API', () => {
      setup();
      const types = ['CreatePromo', 'OrderParts', 'OfferServicePlan', 'SendReminder', 'EnableDeposit', 'ViewBreakdown', 'Unknown'];
      settle(briefing({ insights: [insight({ actionType: types[0] })] }));
      for (const t of types) {
        settle(briefing({ insights: [insight({ actionType: t })] }));
        expect(state.act(I1)).toBe('restricted');
      }
      expect(fake.api.act).not.toHaveBeenCalled();
    });

    it('sends exactly one request and blocks duplicates', () => {
      setup();
      settle();
      expect(state.act(I1)).toBe('started');
      expect(state.act(I1)).toBe('blocked');
      expect(fake.calls['act']).toHaveLength(1);
      expect(fake.api.act).toHaveBeenCalledWith(I1, 'ReviewMechanic');
    });

    it('refuses closed or unknown insights', () => {
      setup();
      settle(briefing({ insights: [insight({ status: 'Actioned' })] }));
      expect(state.act(I1)).toBe('invalid');
      expect(state.act('missing')).toBe('invalid');
    });

    it('does not mark success optimistically and reports the confirmed server result', () => {
      setup();
      settle();
      state.act(I1);
      expect(state.briefing()?.insights[0].status).toBe('Open');
      last('act').subject.next({ actionId: I1, actionType: 'ReviewMechanic', result: 'Recorded' });
      expect(state.notice()?.message).toContain('Recorded');
      expect(fake.calls['getBriefing'].length).toBe(2);
    });

    it('treats 409 as a definite rejection', () => {
      setup();
      settle();
      state.act(I1);
      last('act').subject.error(new ApiError(409, 'CONFLICT', 'x'));
      expect(state.unknownAction()).toBeNull();
      expect(state.notice()?.tone).toBe('error');
      expect(fake.calls['act']).toHaveLength(1);
    });

    it('treats network/server failure as unknown, blocks repeats and reconciles', () => {
      setup();
      settle();
      state.act(I1);
      last('act').subject.error(new ApiError(0, 'NETWORK_ERROR', 'x'));
      expect(state.unknownAction()?.insightId).toBe(I1);
      expect(state.act(I1)).toBe('blocked');
      last('getBriefing').subject.next(briefing({ insights: [insight({ status: 'Actioned' })] }));
      expect(state.unknownAction()).toBeNull();
      expect(state.notice()?.message).toContain('actioned');
      expect(fake.calls['act']).toHaveLength(1);
    });

    it('reconciles to not-applied, and stays unknown if the insight is missing', () => {
      setup();
      settle();
      state.act(I1);
      last('act').subject.error(new ApiError(502, 'SERVER_ERROR', 'x'));
      last('getBriefing').subject.next(briefing());
      expect(state.unknownAction()).toBeNull();
      expect(state.notice()?.message).toContain('not recorded');
      settle();
      state.act(I1);
      last('act').subject.error(new Error('Invalid advisor response: actionType'));
      last('getBriefing').subject.next(briefing({ insights: [] }));
      expect(state.unknownAction()?.checking).toBe(false);
    });
  });

  describe('chat', () => {
    it('rejects empty, whitespace-only and over-long questions without a request', () => {
      setup();
      expect(state.ask('')).toBe('empty');
      expect(state.ask('   \n ')).toBe('empty');
      expect(state.ask('x'.repeat(CHAT_MAX_LENGTH + 1))).toBe('too-long');
      expect(fake.api.ask).not.toHaveBeenCalled();
    });

    it('sends once, ignores duplicates while sending, and renders the answer', () => {
      setup();
      expect(state.ask(' revenue? ')).toBe('started');
      expect(state.ask('again')).toBe('blocked');
      expect(fake.calls['ask']).toHaveLength(1);
      last('ask').subject.next({ answer: 'Rs 100', intent: 'revenue', numbers: {} });
      last('ask').subject.complete();
      expect(state.messages().map((m) => m.role)).toEqual(['manager', 'advisor']);
      expect(state.messages()[1].text).toBe('Rs 100');
      expect(state.sending()).toBe(false);
    });

    it('shows an error without fabricating an answer and does not retry', () => {
      setup();
      state.ask('revenue?');
      last('ask').subject.error(new ApiError(500, 'SERVER_ERROR', 'x'));
      expect(state.chatError()).toContain('could not answer');
      expect(state.messages()).toHaveLength(1);
      expect(fake.calls['ask']).toHaveLength(1);
    });
  });

  describe('session isolation', () => {
    it('clears briefing, chat and requests on logout', () => {
      setup();
      settle();
      state.ask('hello');
      const pending = last('ask');
      session.clearSession();
      TestBed.tick();
      expect(state.briefing()).toBeNull();
      expect(state.messages()).toEqual([]);
      expect(pending.unsubscribed).toBe(true);
    });

    it('drops late responses after an account switch', () => {
      setup();
      state.load();
      const pending = last('getBriefing');
      state.ask('q');
      const chat = last('ask');
      session.setSession(makeSession('mgr-002'));
      TestBed.tick();
      pending.subject.next(briefing());
      chat.subject.next({ answer: 'old', intent: 'x', numbers: {} });
      expect(state.briefing()).toBeNull();
      expect(state.messages()).toEqual([]);
    });

    it('clears on role revocation and refuses loads without a session', () => {
      setup();
      settle();
      session.setSession(makeSession('mgr-001', ['PlatformAdmin']));
      TestBed.tick();
      expect(state.briefing()).toBeNull();
      state.load();
      expect(fake.calls['getBriefing']).toHaveLength(1);
    });
  });
});

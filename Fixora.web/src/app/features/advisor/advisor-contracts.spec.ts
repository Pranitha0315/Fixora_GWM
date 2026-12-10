import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_CONFIG } from '../../core/config/api.config';
import { ACTION_TYPES, INSIGHT_TYPES } from './models/advisor.model';
import { AdvisorApiService } from './services/advisor-api.service';
import { DETECTOR_SAMPLES, I1, I2, rawBriefing, rawInsight } from './testing/advisor.fixtures';
import {
  ACTION_LINKS,
  actionLinkFor,
  EXECUTABLE_ACTIONS,
  isKnownInsightType,
  restrictionReason,
} from './utils/advisor-actions';
import {
  AdvisorResponseError,
  validateActResult,
  validateBriefing,
  validateChatAnswer,
} from './utils/advisor-response.validator';

describe('insight types and action policy', () => {
  it('knows exactly the seven backend detectors', () => {
    expect([...INSIGHT_TYPES].sort()).toEqual(
      ['ChurnRisk', 'ComebackSpike', 'IdleSlot', 'NoShow', 'RevenueDrop', 'StockOut', 'UnpaidInvoice'],
    );
    expect(INSIGHT_TYPES).toHaveLength(7);
    expect(Object.keys(DETECTOR_SAMPLES).sort()).toEqual([...INSIGHT_TYPES].sort());
    expect(isKnownInsightType('Other')).toBe(false);
  });

  it('every backend action type is either executable, linked or explained', () => {
    for (const action of ACTION_TYPES) {
      const handled =
        EXECUTABLE_ACTIONS.includes(action) ||
        actionLinkFor(action) !== null ||
        !restrictionReason(action).startsWith('Unavailable: this action type');
      expect(handled, action).toBe(true);
    }
  });

  it('allows only ReviewMechanic to execute', () => {
    expect([...EXECUTABLE_ACTIONS]).toEqual(['ReviewMechanic']);
    for (const restricted of ['CreatePromo', 'OrderParts', 'OfferServicePlan', 'SendReminder', 'EnableDeposit']) {
      expect(EXECUTABLE_ACTIONS).not.toContain(restricted);
      expect(restrictionReason(restricted).length).toBeGreaterThan(20);
    }
  });

  it('links only to internal allowlisted routes', () => {
    for (const link of Object.values(ACTION_LINKS)) {
      expect(link.route.startsWith('/')).toBe(true);
      expect(link.route.startsWith('//')).toBe(false);
      expect(link.route).not.toContain(':');
    }
    expect(actionLinkFor('https://evil.example')).toBeNull();
    expect(actionLinkFor('__proto__')).toBeNull();
    expect(actionLinkFor('constructor')).toBeNull();
    expect(actionLinkFor('CreatePromo')).toBeNull();
  });
});

describe('advisor validators', () => {
  it('accepts a valid briefing for each detector type', () => {
    for (const [detector, sample] of Object.entries(DETECTOR_SAMPLES)) {
      const b = validateBriefing(
        rawBriefing({ insights: [rawInsight({ detector, ...sample })] }),
      );
      expect(b.insights[0].detector).toBe(detector);
    }
  });

  it('accepts empty insights/outcomes, zero values and unknown detectors', () => {
    const b = validateBriefing(
      rawBriefing({ insights: [rawInsight({ detector: 'FutureDetector', rupeeImpact: 0, sampleSize: 0, evidence: {} })], lastWeekOutcomes: [] }),
    );
    expect(b.insights[0].detector).toBe('FutureDetector');
    expect(validateBriefing(rawBriefing({ insights: [] })).insights).toEqual([]);
  });

  it.each([
    ['bad weekStart', { weekStart: '23-11-2026' }],
    ['insights not array', { insights: {} }],
    ['outcomes missing', { lastWeekOutcomes: undefined }],
    ['negative earnings', { earningsThisMonth: -1 }],
    ['summary number', { summary: 1 }],
    ['duplicate insight ids', { insights: [rawInsight(), rawInsight()] }],
    ['bad insight id', { insights: [rawInsight({ id: 'x' })] }],
    ['bad severity', { insights: [rawInsight({ severity: 'Critical' })] }],
    ['bad status', { insights: [rawInsight({ status: 'Done' })] }],
    ['evidence array', { insights: [rawInsight({ evidence: [] })] }],
    ['evidence non-string value', { insights: [rawInsight({ evidence: { a: 1 } })] }],
    ['evidence missing', { insights: [rawInsight({ evidence: null })] }],
    ['fractional sample size', { insights: [rawInsight({ sampleSize: 1.5 })] }],
    ['NaN impact', { insights: [rawInsight({ rupeeImpact: Number.NaN })] }],
    ['feedback out of range', { insights: [rawInsight({ feedback: 2 })] }],
    ['blank title', { insights: [rawInsight({ title: ' ' })] }],
    ['bad outcome', { lastWeekOutcomes: [{ actionId: 'x' }] }],
    ['bad outcome date', { lastWeekOutcomes: [{ actionId: I2, actionType: 'a', outcomeLabel: null, outcomeValue: null, createdAt: 'x' }] }],
  ])('rejects %s', (_n, o) => {
    expect(() => validateBriefing(rawBriefing(o))).toThrow(AdvisorResponseError);
  });

  it('rejects duplicate outcomes and non-object roots', () => {
    const o = { actionId: I2, actionType: 'ReviewMechanic', outcomeLabel: 'ok', outcomeValue: 1, createdAt: '2026-11-28T10:00:00' };
    expect(() => validateBriefing(rawBriefing({ lastWeekOutcomes: [o, o] }))).toThrow(/duplicate/);
    for (const v of [null, [], 'x', 3]) {
      expect(() => validateBriefing(v)).toThrow(AdvisorResponseError);
    }
  });

  it('validates act results and chat answers', () => {
    expect(validateActResult({ actionId: I1, actionType: 'ReviewMechanic', result: 'Done' }).result).toBe('Done');
    expect(() => validateActResult({ actionId: 'x', actionType: 'a', result: 'r' })).toThrow(AdvisorResponseError);
    expect(() => validateActResult({ actionId: I1, actionType: 'a', result: '' })).toThrow(AdvisorResponseError);
    expect(validateChatAnswer({ answer: 'Hi', intent: 'revenue', numbers: { a: '1' } }).intent).toBe('revenue');
    expect(validateChatAnswer({ answer: 'Hi', intent: 'ai', numbers: {} }).numbers).toEqual({});
    expect(() => validateChatAnswer({ answer: 'Hi', intent: 'x', numbers: { a: 1 } })).toThrow(AdvisorResponseError);
    expect(() => validateChatAnswer({ answer: '', intent: 'x', numbers: {} })).toThrow(AdvisorResponseError);
    expect(() => validateChatAnswer(null)).toThrow(AdvisorResponseError);
  });
});

describe('AdvisorApiService', () => {
  const BASE = 'https://api.fixora.test/api/v1/manager/advisor';
  let service: AdvisorApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
      ],
    });
    service = TestBed.inject(AdvisorApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('GETs the briefing without parameters and validates it', () => {
    const next = vi.fn();
    const result = service.getBriefing();
    http.expectNone(`${BASE}/briefing`);
    result.subscribe(next);
    const req = http.expectOne(`${BASE}/briefing`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    req.flush(rawBriefing());
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed briefings and does not retry', () => {
    const error = vi.fn();
    service.getBriefing().subscribe({ error });
    http.expectOne(`${BASE}/briefing`).flush({});
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(`${BASE}/briefing`);
  });

  it('POSTs chat with a trimmed { question } body', () => {
    service.ask('  revenue?  ').subscribe();
    const req = http.expectOne(`${BASE}/chat`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ question: 'revenue?' });
    req.flush({ answer: 'ok', intent: 'revenue', numbers: {} });
  });

  it('refuses blank questions without any request', () => {
    const error = vi.fn();
    service.ask('   ').subscribe({ error });
    http.expectNone(`${BASE}/chat`);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('POSTs act with an empty body and checks the action type', () => {
    const next = vi.fn();
    const error = vi.fn();
    service.act(I1, 'ReviewMechanic').subscribe({ next, error });
    const req = http.expectOne(`${BASE}/insights/${I1}/act`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ actionId: I2, actionType: 'ReviewMechanic', result: 'Recorded' });
    expect(next).toHaveBeenCalledTimes(1);
    service.act(I1, 'ReviewMechanic').subscribe({ error });
    http.expectOne(`${BASE}/insights/${I1}/act`).flush({ actionId: I2, actionType: 'OrderParts', result: 'x' });
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('does not expose run, simulate or feedback endpoints', () => {
    const keys = Object.getOwnPropertyNames(Object.getPrototypeOf(service));
    expect(keys.sort()).toEqual(['act', 'ask', 'constructor', 'getBriefing']);
  });
});

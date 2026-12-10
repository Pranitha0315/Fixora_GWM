import { INSIGHT_SEVERITIES, INSIGHT_STATUSES, CHAT_INTENTS } from '../models/advisor.model';
import type {
  ActionOutcome,
  AdvisorActResult,
  Briefing,
  ChatAnswer,
  Insight,
  InsightSeverity,
  InsightStatus,
} from '../models/advisor.model';

export class AdvisorResponseError extends Error {
  constructor(readonly field: string) {
    super(`Invalid advisor response: ${field}`);
    this.name = 'AdvisorResponseError';
  }
}

const GUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL = '00000000-0000-0000-0000-000000000000';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

function rec(v: unknown, f: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new AdvisorResponseError(f);
  }
  return v as Record<string, unknown>;
}

function str(v: unknown, f: string, nonEmpty = false): string {
  if (typeof v !== 'string' || (nonEmpty && v.trim() === '')) {
    throw new AdvisorResponseError(f);
  }
  return v;
}

function guid(v: unknown, f: string): string {
  if (typeof v !== 'string' || !GUID.test(v) || v === NIL) {
    throw new AdvisorResponseError(f);
  }
  return v;
}

function num(v: unknown, f: string, opts: { int?: boolean; min?: number; max?: number } = {}): number {
  if (
    typeof v !== 'number' ||
    !Number.isFinite(v) ||
    (opts.int === true && !Number.isSafeInteger(v)) ||
    v < (opts.min ?? 0) ||
    (opts.max !== undefined && v > opts.max)
  ) {
    throw new AdvisorResponseError(f);
  }
  return v;
}

function ts(v: unknown, f: string): string {
  if (typeof v !== 'string' || !ISO_TS.test(v) || !Number.isFinite(Date.parse(v))) {
    throw new AdvisorResponseError(f);
  }
  return v;
}

function stringMap(v: unknown, f: string): Readonly<Record<string, string>> {
  const r = rec(v, f);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(r)) {
    if (key === '__proto__' || typeof value !== 'string') {
      throw new AdvisorResponseError(`${f}.${key}`);
    }
    out[key] = value;
  }
  return out;
}

function insight(v: unknown, i: number): Insight {
  const p = `insights[${i}]`;
  const r = rec(v, p);
  const severity = r['severity'];
  const status = r['status'];
  if (typeof severity !== 'string' || !(INSIGHT_SEVERITIES as readonly string[]).includes(severity)) {
    throw new AdvisorResponseError(`${p}.severity`);
  }
  if (typeof status !== 'string' || !(INSIGHT_STATUSES as readonly string[]).includes(status)) {
    throw new AdvisorResponseError(`${p}.status`);
  }
  return {
    id: guid(r['id'], `${p}.id`),
    detector: str(r['detector'], `${p}.detector`, true),
    severity: severity as InsightSeverity,
    title: str(r['title'], `${p}.title`, true),
    narrative: str(r['narrative'], `${p}.narrative`),
    narrativeTa: str(r['narrativeTa'], `${p}.narrativeTa`),
    evidence: stringMap(r['evidence'], `${p}.evidence`),
    sampleSize: num(r['sampleSize'], `${p}.sampleSize`, { int: true }),
    rupeeImpact: num(r['rupeeImpact'], `${p}.rupeeImpact`),
    actionType: str(r['actionType'], `${p}.actionType`),
    actionLabel: str(r['actionLabel'], `${p}.actionLabel`),
    status: status as InsightStatus,
    feedback: num(r['feedback'], `${p}.feedback`, { int: true, min: -1, max: 1 }),
  };
}

function outcome(v: unknown, i: number): ActionOutcome {
  const p = `lastWeekOutcomes[${i}]`;
  const r = rec(v, p);
  const label = r['outcomeLabel'];
  const value = r['outcomeValue'];
  return {
    actionId: guid(r['actionId'], `${p}.actionId`),
    actionType: str(r['actionType'], `${p}.actionType`),
    outcomeLabel: label === null ? null : str(label, `${p}.outcomeLabel`),
    outcomeValue: value === null ? null : num(value, `${p}.outcomeValue`, { min: -Number.MAX_VALUE }),
    createdAt: ts(r['createdAt'], `${p}.createdAt`),
  };
}

function unique(ids: readonly string[], f: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    const k = id.toLowerCase();
    if (seen.has(k)) {
      throw new AdvisorResponseError(`${f} duplicate`);
    }
    seen.add(k);
  }
}

export function validateBriefing(data: unknown): Briefing {
  const r = rec(data, 'root');
  const weekStart = str(r['weekStart'], 'weekStart');
  if (!DATE_ONLY.test(weekStart) || !Number.isFinite(Date.parse(`${weekStart}T00:00:00Z`))) {
    throw new AdvisorResponseError('weekStart');
  }
  if (!Array.isArray(r['insights'])) {
    throw new AdvisorResponseError('insights');
  }
  if (!Array.isArray(r['lastWeekOutcomes'])) {
    throw new AdvisorResponseError('lastWeekOutcomes');
  }
  const insights = r['insights'].map(insight);
  const outcomes = r['lastWeekOutcomes'].map(outcome);
  unique(insights.map((x) => x.id), 'insights');
  unique(outcomes.map((x) => x.actionId), 'lastWeekOutcomes');
  return {
    weekStart,
    summary: str(r['summary'], 'summary'),
    summaryTa: str(r['summaryTa'], 'summaryTa'),
    insights,
    lastWeekOutcomes: outcomes,
    earningsThisMonth: num(r['earningsThisMonth'], 'earningsThisMonth'),
  };
}

export function validateActResult(data: unknown): AdvisorActResult {
  const r = rec(data, 'root');
  return {
    actionId: guid(r['actionId'], 'actionId'),
    actionType: str(r['actionType'], 'actionType', true),
    result: str(r['result'], 'result', true),
  };
}

export function validateChatAnswer(data: unknown): ChatAnswer {
  const r = rec(data, 'root');
  return {
    answer: str(r['answer'], 'answer', true),
    intent: normaliseIntent(str(r['intent'], 'intent', true)),
    numbers: stringMap(r['numbers'], 'numbers'),
  };
}

/** Unknown or unexpected intents are mapped to "unknown" (never to "ai"). */
function normaliseIntent(value: string): string {
  return (CHAT_INTENTS as readonly string[]).includes(value) ? value : 'unknown';
}

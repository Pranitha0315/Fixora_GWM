import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import type { AdvisorActResult, Briefing, ChatAnswer } from '../models/advisor.model';
import {
  AdvisorResponseError,
  validateActResult,
  validateBriefing,
  validateChatAnswer,
} from '../utils/advisor-response.validator';

const ADVISOR_API = 'api/v1/manager/advisor';

/**
 * Typed access to `AdvisorController` (`Policies.Staff`). Only the verified
 * briefing read, chat and insight-act endpoints are wrapped. Deliberately NOT
 * wrapped: `run` (regenerates insights and notifies all staff),
 * `simulate-next-week` (fabricates demo outcomes) and `feedback`
 * (alters detector thresholds) — all outside the Day12 scope.
 * No retries; unsubscribing cancels.
 */
@Injectable({ providedIn: 'root' })
export class AdvisorApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  /** GET briefing — read-only, latest week's insights (max 5 per run). */
  getBriefing(): Observable<Briefing> {
    return defer(() =>
      this.http.get<unknown>(this.apiUrl.resolve(`${ADVISOR_API}/briefing`)),
    ).pipe(map(validateBriefing));
  }

  /** POST chat { question } */
  ask(question: string): Observable<ChatAnswer> {
    return defer(() => {
      const trimmed = question.trim();
      if (trimmed === '') {
        throw new AdvisorResponseError('question');
      }
      return this.http.post<unknown>(this.apiUrl.resolve(`${ADVISOR_API}/chat`), {
        question: trimmed,
      });
    }).pipe(map(validateChatAnswer));
  }

  /** POST insights/{id}/act {} — gated by the state layer's action allowlist. */
  act(insightId: string, actionType: string): Observable<AdvisorActResult> {
    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(`${ADVISOR_API}/insights/${encodeURIComponent(insightId)}/act`),
        {},
      ),
    ).pipe(
      map(validateActResult),
      map((result) => {
        if (result.actionType !== actionType) {
          throw new AdvisorResponseError('actionType');
        }
        return result;
      }),
    );
  }
}

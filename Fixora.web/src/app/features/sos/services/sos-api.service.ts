import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';
import type {
  SosDispatchRequest,
  SosNoteRequest,
  SosRequest,
  SosStatus,
  SosStatusRequest,
} from '../models/sos.model';
import {
  SosResponseError,
  validateSosListResponse,
  validateSosResponse,
} from '../utils/sos-response.validator';

const SOS_API = 'api/v1/manager/sos';

function toNote(note: string | null | undefined): string | null {
  const trimmed = note?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function requireIdentity(
  response: SosRequest,
  requestedId: string,
): SosRequest {
  if (response.id.toLowerCase() !== requestedId.toLowerCase()) {
    throw new SosResponseError('identity');
  }
  return response;
}

function requireStatus(response: SosRequest, expected: SosStatus): SosRequest {
  if (response.status !== expected) {
    throw new SosResponseError('status');
  }
  return response;
}

/**
 * Typed HTTP access for the manager SOS endpoints
 * (`SosDispatchController`, `Policies.Staff`).
 *
 * - No retries. Mutations are never repeated automatically.
 * - Unsubscribing cancels the request.
 * - Mutation responses must match the requested SOS identity and the
 *   status the operation can produce, otherwise they are rejected.
 * - No detail, search, pagination, reassignment or tracking endpoints exist.
 */
@Injectable({ providedIn: 'root' })
export class SosApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  /** GET api/v1/manager/sos?openOnly=true|false (max 100, newest first). */
  getRequests(openOnly: boolean): Observable<readonly SosRequest[]> {
    return defer(() =>
      this.http.get<unknown>(this.apiUrl.resolve(SOS_API), {
        params: new HttpParams().set('openOnly', openOnly ? 'true' : 'false'),
      }),
    ).pipe(map(validateSosListResponse));
  }

  /** POST api/v1/manager/sos/{id}/acknowledge  { note } */
  acknowledge(id: string, note?: string | null): Observable<SosRequest> {
    const body: SosNoteRequest = { note: toNote(note) };
    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(`${SOS_API}/${encodeURIComponent(id)}/acknowledge`),
        body,
      ),
    ).pipe(
      map(validateSosResponse),
      map((response) => requireIdentity(response, id)),
      map((response) => requireStatus(response, 'Acknowledged')),
    );
  }

  /**
   * POST api/v1/manager/sos/{id}/dispatch  { mechanicId, note }
   * Execution is restricted by the state layer (see SOS_DISPATCH_EXECUTION_ENABLED).
   */
  dispatch(
    id: string,
    mechanicId: string,
    note?: string | null,
  ): Observable<SosRequest> {
    const body: SosDispatchRequest = { mechanicId, note: toNote(note) };
    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(`${SOS_API}/${encodeURIComponent(id)}/dispatch`),
        body,
      ),
    ).pipe(
      map(validateSosResponse),
      map((response) => requireIdentity(response, id)),
      map((response) => requireStatus(response, 'Dispatched')),
      map((response) => {
        if (
          response.assignedMechanicId?.toLowerCase() !==
          mechanicId.toLowerCase()
        ) {
          throw new SosResponseError('assignedMechanicId');
        }
        return response;
      }),
    );
  }

  /** POST api/v1/manager/sos/{id}/status  { status, note } */
  updateStatus(
    id: string,
    status: SosStatus,
    note?: string | null,
  ): Observable<SosRequest> {
    const body: SosStatusRequest = { status, note: toNote(note) };
    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(`${SOS_API}/${encodeURIComponent(id)}/status`),
        body,
      ),
    ).pipe(
      map(validateSosResponse),
      map((response) => requireIdentity(response, id)),
      map((response) => requireStatus(response, status)),
    );
  }
}

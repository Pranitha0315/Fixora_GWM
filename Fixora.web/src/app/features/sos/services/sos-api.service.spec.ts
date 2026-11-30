import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_CONFIG } from '../../../core/config/api.config';
import { MECHANIC_1, rawSos, SOS_A, SOS_B } from '../testing/sos.fixtures';
import { SosApiService } from './sos-api.service';

const BASE = 'https://api.fixora.test/api/v1/manager/sos';

describe('SosApiService', () => {
  let service: SosApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
      ],
    });
    service = TestBed.inject(SosApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('defers requests until subscription', () => {
    const result = service.getRequests(true);
    http.expectNone(`${BASE}?openOnly=true`);
    result.subscribe();
    http.expectOne(`${BASE}?openOnly=true`).flush([]);
  });

  it('requests open SOS with openOnly=true', () => {
    service.getRequests(true).subscribe();
    const req = http.expectOne(`${BASE}?openOnly=true`);
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('requests recent SOS with openOnly=false on the same endpoint', () => {
    service.getRequests(false).subscribe();
    const req = http.expectOne(`${BASE}?openOnly=false`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual(['openOnly']);
    req.flush([]);
  });

  it('rejects invalid list responses without retrying', () => {
    const error = vi.fn();
    service.getRequests(true).subscribe({ error });
    http.expectOne(`${BASE}?openOnly=true`).flush({ invalid: true });
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(`${BASE}?openOnly=true`);
  });

  it('posts acknowledge with a { note } body', () => {
    const next = vi.fn();
    service.acknowledge(SOS_A, '  hello ').subscribe(next);
    const req = http.expectOne(`${BASE}/${SOS_A}/acknowledge`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ note: 'hello' });
    req.flush(rawSos({ status: 'Acknowledged' }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('sends a null note when blank', () => {
    service.acknowledge(SOS_A, '   ').subscribe();
    const req = http.expectOne(`${BASE}/${SOS_A}/acknowledge`);
    expect(req.request.body).toEqual({ note: null });
    req.flush(rawSos({ status: 'Acknowledged' }));
  });

  it('posts dispatch with { mechanicId, note }', () => {
    const next = vi.fn();
    service.dispatch(SOS_A, MECHANIC_1, null).subscribe(next);
    const req = http.expectOne(`${BASE}/${SOS_A}/dispatch`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ mechanicId: MECHANIC_1, note: null });
    req.flush(rawSos({ status: 'Dispatched', assignedMechanicId: MECHANIC_1 }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('posts status with { status, note }', () => {
    const next = vi.fn();
    service.updateStatus(SOS_A, 'Resolved', 'done').subscribe(next);
    const req = http.expectOne(`${BASE}/${SOS_A}/status`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ status: 'Resolved', note: 'done' });
    req.flush(rawSos({ status: 'Resolved' }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('rejects a mutation response for a different SOS', () => {
    const error = vi.fn();
    const next = vi.fn();
    service.acknowledge(SOS_A).subscribe({ next, error });
    http
      .expectOne(`${BASE}/${SOS_A}/acknowledge`)
      .flush(rawSos({ id: SOS_B, status: 'Acknowledged' }));
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('rejects a mutation response with an unexpected status', () => {
    const error = vi.fn();
    service.updateStatus(SOS_A, 'Resolved').subscribe({ error });
    http.expectOne(`${BASE}/${SOS_A}/status`).flush(rawSos({ status: 'OnSite' }));
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('rejects a dispatch response with a different mechanic', () => {
    const error = vi.fn();
    service.dispatch(SOS_A, MECHANIC_1).subscribe({ error });
    http
      .expectOne(`${BASE}/${SOS_A}/dispatch`)
      .flush(rawSos({ status: 'Dispatched', assignedMechanicId: SOS_B }));
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('never retries a failed mutation', () => {
    const error = vi.fn();
    service.acknowledge(SOS_A).subscribe({ error });
    http
      .expectOne(`${BASE}/${SOS_A}/acknowledge`)
      .flush('x', { status: 500, statusText: 'err' });
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(`${BASE}/${SOS_A}/acknowledge`);
  });

  it('cancels the request on unsubscribe', () => {
    const sub = service.getRequests(true).subscribe();
    const req = http.expectOne(`${BASE}?openOnly=true`);
    sub.unsubscribe();
    expect(req.cancelled).toBe(true);
  });
});

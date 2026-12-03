import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_CONFIG } from '../../../core/config/api.config';
import { PartsApiService } from './parts-api.service';

describe('PartsApiService read contracts', () => {
  let service: PartsApiService;
  let http: HttpTestingController;
  const base = 'https://api.fixora.test/api/v1/manager/inventory';
  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting(), {provide: API_CONFIG, useValue: {baseUrl: 'https://api.fixora.test'}}]});
    service = TestBed.inject(PartsApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('defers the parts request until subscription', () => {
    const result = service.getParts();
    http.expectNone(base + '/parts');
    result.subscribe(value => expect(value).toEqual([]));
    const req = http.expectOne(base + '/parts');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });
  it('uses the lowOnly query parameter', () => {
    service.getParts(true).subscribe(value => expect(value).toEqual([]));
    const req = http.expectOne(base + '/parts?lowOnly=true');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });
  it('reads orders using GET', () => {
    service.getOrders().subscribe(value => expect(value).toEqual([]));
    const req = http.expectOne(base + '/orders');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });
  it('rejects malformed parts responses', () => {
    const error = vi.fn();
    service.getParts().subscribe({error});
    http.expectOne(base + '/parts').flush({invalid: true});
    expect(error).toHaveBeenCalledTimes(1);
  });
  it('rejects malformed orders responses', () => {
    const error = vi.fn();
    service.getOrders().subscribe({error});
    http.expectOne(base + '/orders').flush({invalid: true});
    expect(error).toHaveBeenCalledTimes(1);
  });
  it('does not retry failed reads', () => {
    const error = vi.fn();
    service.getParts().subscribe({error});
    http.expectOne(base + '/parts').flush(null, {status: 503, statusText: 'Unavailable'});
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(base + '/parts');
  });
  it('cancels an unsubscribed read', () => {
    const sub = service.getOrders().subscribe();
    const req = http.expectOne(base + '/orders');
    sub.unsubscribe();
    expect(req.cancelled).toBe(true);
  });
});

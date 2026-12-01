import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { AdaptiveQueueExtendApiService } from './adaptive-queue-extend-api.service';

describe('AdaptiveQueueExtendApiService', () => {
  it('AQX-01 posts the extra minutes and reason for one job', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.example.test' } },
      ],
    });
    const api = TestBed.inject(AdaptiveQueueExtendApiService);
    const http = TestBed.inject(HttpTestingController);
    let done = false;
    api.extend('job-1', 30, 'Rusted bolts').subscribe(() => (done = true));
    const req = http.expectOne('https://api.example.test/api/v1/manager/jobs/job-1/extend');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ extraMinutes: 30, reason: 'Rusted bolts' });
    req.flush({});
    expect(done).toBe(true);
    http.verify();
  });
});

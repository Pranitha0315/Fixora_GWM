import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { PasswordResetApiService, PasswordResetError } from './password-reset-api.service';

describe('PasswordResetApiService', () => {
  let api: PasswordResetApiService;
  let http: HttpTestingController;
  const base = 'https://api.example.test/api/v1/manager/auth';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.example.test' } },
      ],
    });
    api = TestBed.inject(PasswordResetApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('PR-01 asks for a code and reads the demo code', () => {
    let devCode: string | null = 'x';
    api.sendCode('owner@fixora.lk').subscribe((r) => (devCode = r.devCode));
    const req = http.expectOne(`${base}/forgot-password`);
    expect(req.request.body).toEqual({ email: 'owner@fixora.lk' });
    req.flush({ email: 'owner@fixora.lk', expiresAt: '2026-12-03T03:10:00Z', devCode: null });
    expect(devCode).toBeNull();
  });

  it('PR-02 passes the server message through on a refused reset', () => {
    let error: unknown;
    api.reset('owner@fixora.lk', '000000', 'NewPass@2026').subscribe({ error: (e) => (error = e) });
    http
      .expectOne(`${base}/reset-password`)
      .flush({ status: 400, code: 'otp_invalid', message: 'Wrong code. 4 attempt(s) left.' }, { status: 400, statusText: 'Bad Request' });
    expect(error).toBeInstanceOf(PasswordResetError);
    expect((error as PasswordResetError).message).toBe('Wrong code. 4 attempt(s) left.');
    expect((error as PasswordResetError).code).toBe('otp_invalid');
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { PasswordResetApiService, PasswordResetError } from '../../services/password-reset-api.service';
import { ForgotPassword } from './forgot-password';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let el: HTMLElement;
  const api = { sendCode: vi.fn(), reset: vi.fn() };
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = (id: string, value: string) => {
    const i = q(id) as HTMLInputElement;
    i.value = value;
    i.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submit = (id: string) => {
    q(id)!.closest('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    api.sendCode.mockReset();
    api.reset.mockReset();
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [provideRouter([]), { provide: PasswordResetApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(ForgotPassword);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('FP-01 asks for a valid email before sending', () => {
    type('fp-email', 'not-an-email');
    submit('fp-send');
    expect(api.sendCode).not.toHaveBeenCalled();
    expect(q('fp-error')?.textContent).toContain('Enter the email');
  });

  it('FP-02 sends the code, then sets the new password', () => {
    api.sendCode.mockReturnValue(of({ email: 'owner@fixora.lk', expiresAt: '', devCode: null }));
    api.reset.mockReturnValue(of(undefined));
    type('fp-email', 'owner@fixora.lk');
    submit('fp-send');
    expect(api.sendCode).toHaveBeenCalledWith('owner@fixora.lk');
    expect(q('fp-info')?.textContent).toContain('6-digit code');
    expect(q('fp-dev-code')).toBeNull();

    type('fp-code', '12a3456');
    expect((q('fp-code') as HTMLInputElement).value).toBe('123456');
    type('fp-new', 'NewPass@2026');
    type('fp-confirm', 'NewPass@2026');
    submit('fp-reset');
    expect(api.reset).toHaveBeenCalledWith('owner@fixora.lk', '123456', 'NewPass@2026');
    expect(q('fp-done')).not.toBeNull();
  });

  it('FP-03 shows the demo code when the backend has no mail server', () => {
    api.sendCode.mockReturnValue(of({ email: 'owner@fixora.lk', expiresAt: '', devCode: '654321' }));
    type('fp-email', 'owner@fixora.lk');
    submit('fp-send');
    expect(q('fp-dev-code')?.textContent).toContain('654321');
  });

  it('FP-04 blocks mismatched passwords and shows the server reason for a wrong code', () => {
    api.sendCode.mockReturnValue(of({ email: 'owner@fixora.lk', expiresAt: '', devCode: null }));
    api.reset.mockReturnValue(throwError(() => new PasswordResetError(400, 'otp_invalid', 'Wrong code. 4 attempt(s) left.')));
    type('fp-email', 'owner@fixora.lk');
    submit('fp-send');
    type('fp-code', '000000');
    type('fp-new', 'NewPass@2026');
    type('fp-confirm', 'Different@2026');
    submit('fp-reset');
    expect(api.reset).not.toHaveBeenCalled();
    expect(q('fp-error')?.textContent).toContain('do not match');

    type('fp-confirm', 'NewPass@2026');
    submit('fp-reset');
    expect(q('fp-error')?.textContent).toContain('Wrong code. 4 attempt(s) left.');
  });
});

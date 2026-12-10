import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { PasswordResetApiService, PasswordResetError } from '../../services/password-reset-api.service';

type Step = 'email' | 'code' | 'done';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/**
 * Forgot password for owners and managers: email → 6-digit code by email →
 * new password. Works for an owner who is also the only manager.
 */
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPassword {
  private readonly api = inject(PasswordResetApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly step = signal<Step>('email');
  /** Prefilled from the login page (?email=...). */
  readonly email = signal((inject(ActivatedRoute).snapshot.queryParamMap.get('email') ?? '').trim());
  readonly code = signal('');
  readonly password = signal('');
  readonly confirm = signal('');
  readonly showPassword = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly devCode = signal<string | null>(null);
  readonly info = signal<string | null>(null);

  readonly passwordProblem = computed(() => {
    const p = this.password();
    if (p.length > 0 && p.length < 8) return 'Use at least 8 characters.';
    if (this.confirm().length > 0 && this.confirm() !== p) return 'The two passwords do not match.';
    return null;
  });

  onInput(target: 'email' | 'code' | 'password' | 'confirm', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this[target].set(target === 'code' ? value.replace(/\D/g, '').slice(0, 6) : value);
    this.error.set(null);
  }

  toggleShow(): void {
    this.showPassword.update((v) => !v);
  }

  sendCode(): void {
    const email = this.email().trim();
    if (!EMAIL.test(email)) {
      this.error.set('Enter the email you sign in with.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api
      .sendCode(email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sent) => {
          this.busy.set(false);
          this.devCode.set(sent.devCode);
          this.info.set(`If ${email} is a FIXORA staff account, a 6-digit code is on its way. It works for 10 minutes.`);
          this.step.set('code');
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.error.set(e instanceof PasswordResetError ? e.message : 'Something went wrong. Try again.');
        },
      });
  }

  reset(): void {
    const code = this.code();
    const password = this.password();
    if (!/^\d{6}$/.test(code)) {
      this.error.set('Enter the 6-digit code from the email.');
      return;
    }
    if (password.length < 8 || password !== this.confirm()) {
      this.error.set(this.passwordProblem() ?? 'Enter the new password twice.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api
      .reset(this.email().trim(), code, password)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.password.set('');
          this.confirm.set('');
          this.step.set('done');
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.error.set(e instanceof PasswordResetError ? e.message : 'Something went wrong. Try again.');
          if (e instanceof PasswordResetError && (e.code === 'otp_expired' || e.code === 'otp_locked')) {
            this.code.set('');
          }
        },
      });
  }

  startOver(): void {
    this.step.set('email');
    this.code.set('');
    this.devCode.set(null);
    this.info.set(null);
    this.error.set(null);
  }
}

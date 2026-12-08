import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ThemeService } from '../../../../core/services/theme.service';
import { AuthService } from '../../../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  /** Carries a typed email to the reset page, so it does not have to be typed again. */
  forgotParams(): Record<string, string> {
    const email = (this.loginForm.controls.email.value ?? '').trim();
    return email ? { email } : {};
  }

  readonly showPassword = signal(false);
  readonly submitted = signal(false);
  readonly loginMessage = signal('');
  readonly isLoading = signal(false);

  private readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly isDarkMode = this.themeService.isDarkMode;

  readonly loginForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    rememberMe: new FormControl(false, { nonNullable: true }),
  });

  constructor() {
    // Keep Remember-me preference only — do not prefill email (placeholder stays visible).
    if (readRememberedEmail()) {
      this.loginForm.patchValue({ rememberMe: true });
    }
  }

  togglePassword(): void {
    this.showPassword.update((visible) => !visible);
  }

  setTheme(dark: boolean): void {
    this.themeService.setTheme(dark ? 'dark' : 'light');
  }

  onSubmit(): void {
    if (this.isLoading()) {
      return;
    }

    this.submitted.set(true);
    this.loginMessage.set('');

    // Browser autofill can paint fields without updating FormControls — sync first.
    const emailEl = document.getElementById('email') as HTMLInputElement | null;
    const passwordEl = document.getElementById('password') as HTMLInputElement | null;
    const nativeEmail = emailEl?.value?.trim() ?? '';
    const nativePassword = passwordEl?.value?.trim() ?? '';
    if (nativeEmail && !this.loginForm.controls.email.value) {
      this.loginForm.controls.email.setValue(nativeEmail);
    }
    if (nativePassword && !this.loginForm.controls.password.value) {
      this.loginForm.controls.password.setValue(nativePassword);
    }

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    const { email, password, rememberMe } = this.loginForm.getRawValue();

    this.isLoading.set(true);

    this.authService.login({ email, password }, rememberMe).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isLoading.set(false)),
    ).subscribe({
      next: () => {
        writeRememberedEmail(rememberMe ? email.trim() : null);
        this.clearPasswordField();

        void this.router.navigate(['/dashboard']).then(
          (navigated) => {
            if (!navigated) {
              this.authService.logout();
              this.loginMessage.set(
                'Unable to open the dashboard. Please sign in again.',
              );
            }
          },
          () => {
            this.authService.logout();
            this.loginMessage.set(
              'Unable to open the dashboard. Please sign in again.',
            );
          },
        );
      },
      error: (error: unknown) => {
        this.clearPasswordField();
        this.loginMessage.set(this.getLoginError(error));
      },
    });
  }

  /** Clears password without flashing the “Password is required” field error. */
  private clearPasswordField(): void {
    this.submitted.set(false);
    this.showPassword.set(false);
    const password = this.loginForm.controls.password;
    password.reset('');
    password.markAsPristine();
    password.markAsUntouched();
  }

  private getLoginError(error: unknown): string {
    const status =
      typeof error === 'object' &&
      error !== null &&
      'status' in error
        ? error.status
        : undefined;

    switch (status) {
      case 0:
        return 'Unable to connect to the server.';
      case 400:
      case 401:
      case 403:
        return 'Invalid credentials or access not permitted.';
      case 429:
        return 'Too many attempts. Please try again later.';
      default:
        return 'Unable to sign in. Please try again.';
    }
  }
}

const REMEMBERED_EMAIL_KEY = 'fixora.manager.rememberedEmail';

function readRememberedEmail(): string | null {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(REMEMBERED_EMAIL_KEY)
      : null;
  } catch {
    return null;
  }
}

function writeRememberedEmail(email: string | null): void {
  try {
    if (typeof localStorage === 'undefined') {
      return;
    }
    if (email) {
      localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    } else {
      localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  } catch {
    // Storage may be unavailable in restricted browsers.
  }
}

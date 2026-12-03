import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Login } from './login';
import { AuthService } from '../../../../core/auth/auth.service';
import type { AuthUser } from '../../../../core/models/auth-user.model';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let router: Router;

  const auth = {
    login: vi.fn<AuthService['login']>(),
    logout: vi.fn(),
  };

  const user: AuthUser = {
    id: 'test-manager-001',
    displayName: 'Test Manager',
    email: 'manager@example.test',
    roles: ['Manager'],
  };

  const fillValidForm = (): void => {
    component.loginForm.controls.email.setValue(
      'manager@example.test',
    );

    component.loginForm.controls.password.setValue(
      'test-password',
    );
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    auth.login.mockReset();
    auth.logout.mockReset();

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: auth,
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);

    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;

    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('LG-01 creates the login component', () => {
    expect(component).toBeTruthy();
  });

  it('LG-02 rejects an empty form', () => {
    component.onSubmit();

    expect(auth.login).not.toHaveBeenCalled();
    expect(component.loginForm.invalid).toBe(true);
  });

  it('LG-03 rejects an invalid email', () => {
    fillValidForm();

    component.loginForm.controls.email.setValue('invalid');

    component.onSubmit();

    expect(auth.login).not.toHaveBeenCalled();
  });

  it('LG-04 submits valid credentials', () => {
    fillValidForm();
    auth.login.mockReturnValue(of(user));

    component.onSubmit();

    expect(auth.login).toHaveBeenCalledWith({
      email: 'manager@example.test',
      password: 'test-password',
    }, false);
  });

  it('LG-05 navigates to dashboard after login', () => {
    fillValidForm();
    auth.login.mockReturnValue(of(user));

    component.onSubmit();

    expect(router.navigate).toHaveBeenCalledWith([
      '/dashboard',
    ]);
  });

  it('LG-06 manages the loading state', () => {
    fillValidForm();

    const response = new Subject<AuthUser>();

    auth.login.mockReturnValue(response);

    component.onSubmit();

    expect(component.isLoading()).toBe(true);

    response.next(user);
    response.complete();

    expect(component.isLoading()).toBe(false);
  });

  it('LG-07 prevents duplicate login requests', () => {
    fillValidForm();

    const response = new Subject<AuthUser>();

    auth.login.mockReturnValue(response);

    component.onSubmit();
    component.onSubmit();

    expect(auth.login).toHaveBeenCalledTimes(1);

    response.complete();
  });

  it('LG-08 handles invalid credentials', () => {
    fillValidForm();

    auth.login.mockReturnValue(
      throwError(() => ({ status: 401 })),
    );

    component.onSubmit();

    expect(component.loginMessage()).toBe(
      'Invalid credentials or access not permitted.',
    );

    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.isLoading()).toBe(false);
  });

  it('LG-09 handles unavailable backend', () => {
    fillValidForm();

    auth.login.mockReturnValue(
      throwError(() => ({ status: 0 })),
    );

    component.onSubmit();

    expect(component.loginMessage()).toBe(
      'Unable to connect to the server.',
    );
  });

  it('LG-10 clears password after successful login', () => {
    fillValidForm();

    auth.login.mockReturnValue(of(user));

    component.onSubmit();

    expect(component.loginForm.controls.password.value)
      .toBe('');

    expect(component.showPassword()).toBe(false);
  });

  it('LG-11 passes Remember Me to the login call', () => {
    fillValidForm();
    component.loginForm.controls.rememberMe.setValue(true);

    auth.login.mockReturnValue(of(user));

    component.onSubmit();

    expect(component.loginForm.controls.rememberMe.enabled).toBe(true);
    expect(auth.login).toHaveBeenCalledWith(
      expect.objectContaining({ password: expect.any(String) }),
      true,
    );
  });

  it('LG-11b shows the open eye only while the password is visible', () => {
    const input: HTMLInputElement =
      fixture.nativeElement.querySelector('#password');
    const toggle: HTMLButtonElement =
      fixture.nativeElement.querySelector('.password-toggle');

    expect(input.type).toBe('password');
    expect(toggle.querySelector('path[d="M3 3l18 18"]')).not.toBeNull();

    toggle.click();
    fixture.detectChanges();

    expect(input.type).toBe('text');
    expect(toggle.querySelector('path[d="M3 3l18 18"]')).toBeNull();
    expect(toggle.querySelector('circle')).not.toBeNull();
  });

  it('LG-12 clears session when navigation fails', async () => {
    fillValidForm();

    vi.mocked(router.navigate).mockResolvedValue(false);

    auth.login.mockReturnValue(of(user));

    component.onSubmit();

    await fixture.whenStable();

    expect(auth.logout).toHaveBeenCalled();

    expect(component.loginMessage()).toContain(
      'Unable to open the dashboard',
    );
  });

  describe('redesigned UI', () => {
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

    it('LG-13 shows the approved branding and hero copy', () => {
      const text = el().textContent ?? '';

      expect(text).toContain('MANAGER PORTAL');
      expect(text).toContain('Smart Garage Management');
      expect(el().querySelector('h1')?.textContent).toContain('Your Workshop Operations');
      expect(el().querySelector('h1 span')?.textContent).toContain('In One Platform');
      expect(text).toContain('Welcome back');
      expect(text).toContain('Secure access for authorized staff');
    });

    it('LG-14 lists three SVG feature groups', () => {
      const features = el().querySelectorAll('.feature');

      expect(features.length).toBe(3);
      features.forEach((feature) => {
        expect(feature.querySelector('svg')).not.toBeNull();
      });
      expect(el().querySelector('.feature-list')?.textContent).toContain('Bookings & Job Management');
    });

    it('LG-15 links to password recovery and has no Google sign-in', () => {
      const forgot = el().querySelector<HTMLAnchorElement>('[data-testid="forgot-password-link"]');

      expect(forgot?.getAttribute('href')).toBe('/login/forgot-password');
      expect(el().querySelector('.google-login-button')).toBeNull();
    });

    it('LG-16 labels inputs and announces validation errors', () => {
      expect(el().querySelector('label[for="email"]')).not.toBeNull();
      expect(el().querySelector('label[for="password"]')).not.toBeNull();

      component.onSubmit();
      fixture.detectChanges();

      const errors = el().querySelectorAll('.field-error');

      expect(errors.length).toBe(2);
      errors.forEach((error) => expect(error.getAttribute('role')).toBe('alert'));
      expect(el().querySelector('#email')?.getAttribute('aria-describedby')).toBe('email-error');
    });

    it('LG-17 toggles password visibility accessibly', () => {
      const toggle = el().querySelector<HTMLButtonElement>('.password-toggle');
      const input = el().querySelector<HTMLInputElement>('#password');

      expect(toggle?.getAttribute('aria-label')).toBe('Show password');
      toggle?.click();
      fixture.detectChanges();

      expect(input?.type).toBe('text');
      expect(toggle?.getAttribute('aria-label')).toBe('Hide password');
    });

    it('LG-18 switches theme through the theme service', () => {
      component.setTheme(true);
      fixture.detectChanges();

      expect(el().querySelector('.login-page')?.classList.contains('dark-theme')).toBe(true);

      component.setTheme(false);
      fixture.detectChanges();

      expect(el().querySelector('.login-page')?.classList.contains('dark-theme')).toBe(false);
    });

    it('LG-19 shows login failures as an alert', () => {
      fillValidForm();
      auth.login.mockReturnValue(throwError(() => ({ status: 401 })));

      component.onSubmit();
      fixture.detectChanges();

      expect(el().querySelector('.login-feedback')?.getAttribute('role')).toBe('alert');
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { AuthSession } from '../models/auth-session.model';
import type { AuthRole } from '../models/auth-role.model';

import { AUTH_GATEWAY } from './auth-gateway';
import type { AuthGateway } from './auth-gateway';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

describe('AuthService', () => {
  let service: AuthService;
  let sessionService: SessionService;

  const gateway = {
    login: vi.fn<AuthGateway['login']>(),
    refresh: vi.fn<NonNullable<AuthGateway['refresh']>>(),
    logout: vi.fn<NonNullable<AuthGateway['logout']>>(),
  };

  const credentials = {
    email: 'manager@example.test',
    password: 'test-password',
  };

  const createSession = (
    roles: readonly AuthRole[] = ['Manager'],
  ): AuthSession => ({
    accessToken: 'test-access-token',
    expiresAt: Date.now() + 60000,
    user: {
      id: 'test-user-001',
      displayName: 'Test User',
      email: 'manager@example.test',
      roles,
    },
  });

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    gateway.login.mockReset();
    gateway.refresh.mockReset();
    gateway.logout.mockReset();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AUTH_GATEWAY,
          useValue: gateway,
        },
      ],
    });

    service = TestBed.inject(AuthService);
    sessionService = TestBed.inject(SessionService);
  });

  it('should create the authentication service', () => {
    expect(service).toBeTruthy();
  });

  it('should start without authentication', () => {
    expect(service.isAuthenticated()).toBe(false);
    expect(service.getCurrentUser()).toBeNull();
  });

  it('should authenticate a manager', async () => {
    gateway.login.mockReturnValue(of(createSession()));

    const user = await firstValueFrom(
      service.login(credentials),
    );

    expect(user.roles).toContain('Manager');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('should authenticate an owner', async () => {
    gateway.login.mockReturnValue(
      of(createSession(['Owner'])),
    );

    await firstValueFrom(service.login(credentials));

    expect(service.hasRole('Owner')).toBe(true);
  });

  it('should reject an unauthorized role', async () => {
    gateway.login.mockReturnValue(
      of(createSession(['PlatformAdmin'])),
    );

    await expect(
      firstValueFrom(service.login(credentials)),
    ).rejects.toThrow('Access to Manager Portal is not permitted');

    expect(service.isAuthenticated()).toBe(false);
  });

  it('should reject missing credentials', async () => {
    await expect(
      firstValueFrom(
        service.login({ email: '', password: '' }),
      ),
    ).rejects.toThrow('Email and password are required');

    expect(gateway.login).not.toHaveBeenCalled();
  });

  it('should handle authentication failure', async () => {
    gateway.login.mockReturnValue(
      throwError(() => new Error('Invalid credentials')),
    );

    await expect(
      firstValueFrom(service.login(credentials)),
    ).rejects.toThrow('Invalid credentials');

    expect(service.isAuthenticated()).toBe(false);
  });

  it('should store the authenticated session', async () => {
    gateway.login.mockReturnValue(of(createSession()));

    await firstValueFrom(service.login(credentials));

    expect(sessionService.getAccessToken())
      .toBe('test-access-token');
  });

  it('should reject an expired session', async () => {
    gateway.login.mockReturnValue(
      of({
        ...createSession(),
        expiresAt: Date.now() - 1000,
      }),
    );

    await expect(
      firstValueFrom(service.login(credentials)),
    ).rejects.toThrow('Invalid or expired authentication session');

    expect(service.isAuthenticated()).toBe(false);
  });

  it('should provide the current authenticated user', async () => {
    gateway.login.mockReturnValue(of(createSession()));

    await firstValueFrom(service.login(credentials));

    expect(service.getCurrentUser()?.id)
      .toBe('test-user-001');
  });

  it('should clear authentication during logout', async () => {
    gateway.login.mockReturnValue(of(createSession()));

    await firstValueFrom(service.login(credentials));

    service.logout();

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getCurrentUser()).toBeNull();
  });

  it('should reject a delayed login response after logout', async () => {
    const response = new Subject<AuthSession>();

    gateway.login.mockReturnValue(response);

    const result = firstValueFrom(service.login(credentials));

    service.logout();

    response.next(createSession());

    await expect(result).rejects.toThrow(
      'Authentication request was superseded',
    );

    expect(service.isAuthenticated()).toBe(false);
  });

  it('AS-RM1 Remember Me keeps the session after the browser is closed', async () => {
    gateway.login.mockReturnValue(of(createSession()));

    await firstValueFrom(service.login(credentials, true));

    expect(localStorage.getItem('fixora.manager.session')).not.toBeNull();
    expect(sessionStorage.getItem('fixora.manager.session')).toBeNull();
  });

  it('AS-RM2 without Remember Me the session lives only in this tab', async () => {
    gateway.login.mockReturnValue(of(createSession()));

    await firstValueFrom(service.login(credentials));

    expect(sessionStorage.getItem('fixora.manager.session')).not.toBeNull();
    expect(localStorage.getItem('fixora.manager.session')).toBeNull();
  });

  it('AS-RM3 restores a saved session on page load', async () => {
    localStorage.setItem(
      'fixora.manager.session',
      JSON.stringify({ ...createSession(), expiresAt: Date.now() + 10 * 60_000 }),
    );

    await service.restoreSession();

    expect(service.isAuthenticated()).toBe(true);
    expect(gateway.refresh).not.toHaveBeenCalled();
  });

  it('AS-RM4 renews an expired saved session with the refresh token', async () => {
    localStorage.setItem(
      'fixora.manager.session',
      JSON.stringify({
        ...createSession(),
        expiresAt: Date.now() - 1000,
        refreshToken: 'old-refresh',
        refreshExpiresAt: Date.now() + 86_400_000,
      }),
    );
    gateway.refresh.mockReturnValue(of({
      ...createSession(),
      accessToken: 'new-access-token',
      expiresAt: Date.now() + 30 * 60_000,
      refreshToken: 'new-refresh',
    }));

    await service.restoreSession();

    expect(gateway.refresh).toHaveBeenCalledWith('old-refresh', expect.anything());
    expect(sessionService.getAccessToken()).toBe('new-access-token');
    expect(
      JSON.parse(localStorage.getItem('fixora.manager.session') ?? '{}').refreshToken,
    ).toBe('new-refresh');
    gateway.logout.mockReturnValue(of(null));
    service.logout();
  });

  it('AS-RM5 drops a saved session that cannot be renewed', async () => {
    localStorage.setItem(
      'fixora.manager.session',
      JSON.stringify({
        ...createSession(),
        expiresAt: Date.now() - 1000,
        refreshToken: 'revoked',
      }),
    );
    gateway.refresh.mockReturnValue(throwError(() => new Error('401')));

    await service.restoreSession();

    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('fixora.manager.session')).toBeNull();
  });

  it('AS-RM6 logout clears storage and revokes the refresh token', async () => {
    gateway.login.mockReturnValue(of({
      ...createSession(),
      expiresAt: Date.now() + 30 * 60_000,
      refreshToken: 'r1',
    }));
    gateway.logout.mockReturnValue(of(null));

    await firstValueFrom(service.login(credentials, true));
    service.logout();

    expect(localStorage.getItem('fixora.manager.session')).toBeNull();
    expect(gateway.logout).toHaveBeenCalledWith('r1');
  });
});

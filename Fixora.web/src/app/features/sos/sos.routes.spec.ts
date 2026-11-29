import { describe, expect, it } from 'vitest';

import { routes } from '../../app.routes';
import { authChildGuard, authGuard } from '../../core/guards/auth.guard';
import { managerRoleChildGuard, managerRoleGuard } from '../../core/guards/role.guard';
import { SOS_ROUTES } from './sos.routes';
import { SosRealtimeService } from './services/sos-realtime.service';
import { SosStateService } from './services/sos-state.service';

describe('SOS routing', () => {
  const shell = routes.find((route) => route.path === '' && route.children)!;

  it('is registered under the protected manager shell', () => {
    const sosRoute = shell.children?.find((child) => child.path === 'sos');
    expect(sosRoute).toBeDefined();
    expect(sosRoute?.loadChildren).toBeTypeOf('function');
    expect(shell.canActivate).toEqual([authGuard, managerRoleGuard]);
    expect(shell.canActivateChild).toEqual([authChildGuard, managerRoleChildGuard]);
  });

  it('is lazy loaded and resolves the SOS routes', async () => {
    const sosRoute = shell.children!.find((child) => child.path === 'sos')!;
    const loaded = await (sosRoute.loadChildren as () => Promise<unknown>)();
    expect(loaded).toBe(SOS_ROUTES);
  });

  it('scopes state and realtime to the route injector', () => {
    expect(SOS_ROUTES[0].providers).toEqual([SosStateService, SosRealtimeService]);
    expect(SOS_ROUTES[0].title).toBe('FIXORA | SOS');
  });

  it('lazy loads the page component', async () => {
    const component = await (SOS_ROUTES[0].loadComponent as () => Promise<unknown>)();
    expect(component).toBeTruthy();
  });
});

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';

import { ThemeService } from '../../core/services/theme.service';
import { NotificationInboxService } from '../../features/notifications/services/notification-inbox.service';
import { AuthService } from '../../core/auth/auth.service';
import { ControlSwitch } from '../control-switch/control-switch';

const PAGE_TITLES: Readonly<Record<string, string>> = {
  dashboard: 'Dashboard',
  bookings: 'Bookings',
  vehicles: 'Vehicles',
  'job-cards': 'Job Cards',
  'adaptive-queue': 'Adaptive Queue',
  mechanics: 'Mechanics',
  'spare-parts': 'Spare Parts',
  inventory: 'Inventory',
  billing: 'Billing',
  reports: 'Reports',
  notifications: 'Notifications',
  drivesense: 'DriveSense',
  sos: 'Roadside SOS',
  advisor: 'Smart Advisor',
  settings: 'Workshop Settings',
};

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, ControlSwitch],
  templateUrl: './topbar.html',
  styleUrl: './topbar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Topbar {
  private readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  /** Desktop sidebar collapsed state (for the toggle's accessible state). */
  readonly sidebarCollapsed = input(false);
  /** Asks the shell to collapse / open the navigation. */
  readonly menuToggle = output<void>();

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Current page label derived from the first URL segment. */
  readonly pageTitle = computed(() => {
    const segment = this.url().split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? 'dashboard';
    return PAGE_TITLES[segment] ?? 'Manager Portal';
  });

  readonly isDarkMode = this.themeService.isDarkMode;

  /** Unread notifications from the backend; the bell shows it only when known and above zero. */
  private readonly inbox = inject(NotificationInboxService);
  readonly unread = computed(() => {
    const count = this.inbox.unreadCount();
    return count !== null && count > 0 ? count : null;
  });
  readonly isLoggingOut = signal(false);
  readonly logoutError = signal('');

  get accountName(): string {
    return this.authService.getCurrentUser()?.displayName
      ?? 'Guest';
  }

  get accountRole(): string {
    return this.authService.getCurrentUser()?.roles.join(', ')
      || 'Signed out';
  }

  get accountInitial(): string {
    return this.accountName.trim().charAt(0).toUpperCase()
      || '?';
  }

  toggleTheme(): void {
    this.themeService.setTheme(
      this.isDarkMode() ? 'light' : 'dark',
    );
  }

  async logout(): Promise<void> {
    if (this.isLoggingOut()) {
      return;
    }

    this.isLoggingOut.set(true);
    this.logoutError.set('');

    this.authService.logout();

    try {
      const navigated = await this.router.navigate(
        ['/login'],
        { replaceUrl: true },
      );

      if (!navigated) {
        this.logoutError.set(
          'Signed out. Please reopen the login page.',
        );
      }
    } catch {
      this.logoutError.set(
        'Signed out. Please reopen the login page.',
      );
    } finally {
      this.isLoggingOut.set(false);
    }
  }
}

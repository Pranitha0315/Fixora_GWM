import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { BrainCircuitIcon } from '../../shared/components/brain-circuit-icon/brain-circuit-icon';
import { NotificationInboxService } from '../../features/notifications/services/notification-inbox.service';
import { RouterLink, RouterLinkActive } from '@angular/router';

export interface NavigationItem {
  readonly label: string;
  readonly route: string;
  /** SVG path data (24x24 viewBox, stroke icon). Inline, no icon library. */
  readonly iconPath: string;
}

export interface NavigationGroup {
  readonly heading: string;
  readonly items: readonly NavigationItem[];
}

const ICONS = {
  dashboard: 'M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z',
  bookings: 'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  vehicles: 'M3 17h18v-4l-2-6H5l-2 6z M3 13h18 M7 17v3 M17 17v3 M7 15h.01 M17 15h.01',
  jobCards: 'M9 3h6v3H9z M7 4H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2 M8 12h8 M8 16h5',
  queue: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  mechanics: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
  spareParts: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1',
  inventory: 'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8',
  billing: 'M6 2h12v20l-3-2-3 2-3-2-3 2z M9 7h6 M9 11h6 M9 15h4',
  reports: 'M4 20V10 M10 20V4 M16 20v-8 M22 20H2',
  notifications: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  driveSense: 'M12 21a9 9 0 1 1 9-9 M12 12l4-4 M12 3v2 M3 12h2',
  sos: 'M12 3l10 18H2z M12 10v4 M12 18h.01',
  advisor: 'M9 18h6 M10 22h4 M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z',
} as const;

/** Grouped navigation. Route paths and guards are unchanged. */
export const NAVIGATION_GROUPS: readonly NavigationGroup[] = [
  {
    heading: 'WORKSPACE',
    items: [
      { label: 'Dashboard', route: '/dashboard', iconPath: ICONS.dashboard },
      { label: 'Bookings', route: '/bookings', iconPath: ICONS.bookings },
      { label: 'Vehicles', route: '/vehicles', iconPath: ICONS.vehicles },
      { label: 'Job Cards', route: '/job-cards', iconPath: ICONS.jobCards },
      { label: 'Adaptive Queue', route: '/adaptive-queue', iconPath: ICONS.queue },
      { label: 'Mechanics', route: '/mechanics', iconPath: ICONS.mechanics },
    ],
  },
  {
    heading: 'BUSINESS',
    items: [
      { label: 'Spare Parts', route: '/spare-parts', iconPath: ICONS.spareParts },
      { label: 'Inventory', route: '/inventory', iconPath: ICONS.inventory },
      { label: 'Billing', route: '/billing', iconPath: ICONS.billing },
      { label: 'Reports', route: '/reports', iconPath: ICONS.reports },
    ],
  },
  {
    heading: 'SMART SERVICES',
    items: [
      { label: 'Notifications', route: '/notifications', iconPath: ICONS.notifications },
      { label: 'DriveSense', route: '/drivesense', iconPath: ICONS.driveSense },
      { label: 'Roadside SOS', route: '/sos', iconPath: ICONS.sos },
      { label: 'Smart Advisor', route: '/advisor', iconPath: ICONS.advisor },
    ],
  },
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [BrainCircuitIcon, RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  /** Desktop collapsed (icon-only) state, controlled by the shell. */
  readonly collapsed = input(false);
  /** Emitted when a link is chosen so the mobile drawer can close. */
  readonly navigated = output<void>();

  protected readonly navigationGroups = NAVIGATION_GROUPS;
  private readonly inbox = inject(NotificationInboxService);

  /** Authoritative unread count from the backend, shown only when known and above zero. */
  protected readonly unread = this.inbox.unreadCount;
}

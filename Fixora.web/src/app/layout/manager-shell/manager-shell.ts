import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { NotificationInboxService } from '../../features/notifications/services/notification-inbox.service';
import { AdvisorFab } from '../advisor-fab/advisor-fab';
import { Sidebar } from '../sidebar/sidebar';
import { Topbar } from '../topbar/topbar';

const MOBILE_QUERY = '(max-width: 768px)';

@Component({
  selector: 'app-manager-shell',
  standalone: true,
  imports: [RouterOutlet, Sidebar, Topbar, AdvisorFab],
  templateUrl: './manager-shell.html',
  styleUrl: './manager-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManagerShell implements OnInit {
  private readonly inbox = inject(NotificationInboxService);

  /** Starts the session-bound inbox once; it stops itself on logout or session change. */
  ngOnInit(): void {
    this.inbox.start();
  }

  /** Desktop: icon-only sidebar. */
  readonly collapsed = signal(false);
  /** Mobile: off-canvas drawer. */
  readonly drawerOpen = signal(false);

  private isMobile(): boolean {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(MOBILE_QUERY).matches
      : false;
  }

  toggleMenu(): void {
    if (this.isMobile()) {
      this.drawerOpen.update((open) => !open);
    } else {
      this.collapsed.update((value) => !value);
    }
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeDrawer();
  }
}

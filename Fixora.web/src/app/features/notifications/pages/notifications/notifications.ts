import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NotificationInboxService } from '../../services/notification-inbox.service';

@Component({
  imports: [DatePipe, RouterLink],
  selector: 'app-notifications',
  styleUrl: './notifications.scss',
  templateUrl: './notifications.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Notifications implements OnInit {
  protected readonly inbox = inject(NotificationInboxService);
  protected readonly filter = signal<'all' | 'unread'>('all');

  protected readonly shown = computed(() =>
    this.filter() === 'unread' ? this.inbox.items().filter((n) => !n.read) : this.inbox.items(),
  );

  protected readonly live = computed(() => {
    switch (this.inbox.realtime()) {
      case 'connected':
        return 'Live updates connected';
      case 'connecting':
        return 'Connecting to live updates';
      case 'reconnecting':
        return 'Reconnecting to live updates';
      case 'unavailable':
        return 'Live updates unavailable. Use Refresh.';
      default:
        return 'Live updates off';
    }
  });

  ngOnInit(): void {
    this.inbox.start();
  }
}

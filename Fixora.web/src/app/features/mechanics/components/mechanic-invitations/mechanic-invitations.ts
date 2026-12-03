import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { OnInit } from '@angular/core';

import { ApiError } from '../../../../core/models/api-error.model';
import { Button } from '../../../../shared/components/button/button';
import { ConfirmationDialog } from '../../../../shared/components/confirmation-dialog/confirmation-dialog';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import type { StatusBadgeTone } from '../../../../shared/components/status-badge/status-badge';
import { ToastService } from '../../../../shared/services/toast.service';
import { invitationLink } from '../../models/invitation.model';
import type { MechanicInvitation } from '../../models/invitation.model';
import { InvitationsApiService } from '../../services/invitations-api.service';

const TONES: Record<string, StatusBadgeTone> = {
  Pending: 'warning',
  Accepted: 'success',
  Revoked: 'neutral',
  Expired: 'neutral',
};

/**
 * Invite a new mechanic: the manager enters a name and phone, the server makes a
 * 7-day code; the mechanic opens the link (or types the code) in the mechanic app,
 * sets a 4-digit PIN and joins the roster.
 */
@Component({
  selector: 'app-mechanic-invitations',
  standalone: true,
  imports: [Button, ConfirmationDialog, DatePipe, StatusBadge],
  templateUrl: './mechanic-invitations.html',
  styleUrl: './mechanic-invitations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MechanicInvitations implements OnInit {
  private readonly api = inject(InvitationsApiService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Tells the page to reload the roster (someone may have joined). */
  readonly changed = output<void>();

  readonly invitations = signal<readonly MechanicInvitation[]>([]);
  readonly loadError = signal(false);
  readonly name = signal('');
  readonly phone = signal('');
  readonly formError = signal<string | null>(null);
  readonly sending = signal(false);
  readonly created = signal<MechanicInvitation | null>(null);
  readonly revoking = signal<MechanicInvitation | null>(null);
  readonly revokeBusy = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.invitations.set(list);
          this.loadError.set(false);
        },
        error: () => this.loadError.set(true),
      });
  }

  onName(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  onPhone(event: Event): void {
    this.phone.set((event.target as HTMLInputElement).value);
  }

  send(): void {
    const name = this.name().trim();
    const phone = this.phone().trim();
    if (!name || !/^\+?[0-9 ]{9,15}$/.test(phone)) {
      this.formError.set('Enter the mechanic’s name and a phone number (9 to 15 digits).');
      return;
    }
    this.formError.set(null);
    this.sending.set(true);
    this.api
      .create({ name, phone })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
          this.sending.set(false);
          this.created.set(inv);
          this.name.set('');
          this.phone.set('');
          this.toast.success('Invitation created', `Share the code ${inv.token} with ${inv.name}.`);
          this.load();
        },
        error: (e: unknown) => {
          this.sending.set(false);
          this.formError.set(
            e instanceof ApiError && e.status === 400 && e.message ? e.message : 'The invitation could not be created. Try again.',
          );
        },
      });
  }

  link(token: string): string | null {
    return invitationLink(token);
  }

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success('Copied', text);
    } catch {
      // A blocked clipboard is fine: the code is on screen.
    }
  }

  tone(status: string): StatusBadgeTone {
    return TONES[status] ?? 'neutral';
  }

  askRevoke(inv: MechanicInvitation): void {
    this.revoking.set(inv);
  }

  cancelRevoke(): void {
    if (!this.revokeBusy()) this.revoking.set(null);
  }

  confirmRevoke(): void {
    const inv = this.revoking();
    if (!inv || this.revokeBusy()) return;
    this.revokeBusy.set(true);
    this.api
      .revoke(inv.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.revokeBusy.set(false);
          this.revoking.set(null);
          if (this.created()?.id === inv.id) this.created.set(null);
          this.toast.success('Invitation cancelled', `${inv.name} can no longer use the code.`);
          this.load();
          this.changed.emit();
        },
        error: () => {
          this.revokeBusy.set(false);
          this.revoking.set(null);
          this.toast.error('Invitation not cancelled', 'Refresh and try again.');
          this.load();
        },
      });
  }
}

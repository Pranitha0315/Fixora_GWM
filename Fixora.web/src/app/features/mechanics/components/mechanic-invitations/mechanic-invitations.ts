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
import { invitationLink, whatsappLink } from '../../models/invitation.model';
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
  /** Invite id whose SMS is being re-sent. */
  readonly resending = signal<string | null>(null);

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
          this.announceSms(inv, 'Invitation created');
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

  whatsapp(inv: MechanicInvitation): string | null {
    // A localhost link cannot open on the mechanic's phone: send the code only.
    const url = this.link(inv.token);
    return whatsappLink(inv, url && !/\/\/(localhost|127\.0\.0\.1)\b/.test(url) ? url : null);
  }

  /** What happened to the SMS, in words the manager can act on. */
  smsText(inv: MechanicInvitation): string | null {
    const sms = inv.sms;
    if (!sms) return null;
    if (sms === 'sent') return `SMS sent to ${inv.phone}.`;
    if (sms === 'off') return 'SMS is not set up on the server. Send the code on WhatsApp or tell the mechanic.';
    return `SMS not sent (${sms.replace(/^failed:\s*/, '')}). Send it again or use WhatsApp.`;
  }

  resendSms(inv: MechanicInvitation): void {
    if (this.resending()) return;
    this.resending.set(inv.id);
    this.api
      .resendSms(inv.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.resending.set(null);
          if (this.created()?.id === inv.id) this.created.set(updated);
          this.announceSms(updated, 'Invitation sent again');
        },
        error: (e: unknown) => {
          this.resending.set(null);
          const status = e instanceof ApiError ? e.status : 0;
          this.toast.error(
            'SMS not sent',
            status === 503
              ? 'The SMS service is not set up or not reachable. Send the code on WhatsApp instead.'
              : status === 409
                ? 'Only a pending invitation can be sent again.'
                : 'Try again, or send the code on WhatsApp.',
          );
        },
      });
  }

  private announceSms(inv: MechanicInvitation, title: string): void {
    if (inv.sms === 'sent') {
      this.toast.success(title, `SMS with the code sent to ${inv.name} (${inv.phone}).`);
    } else if (inv.sms === 'off') {
      this.toast.info(title, `Share the code ${inv.token} with ${inv.name}.`);
    } else if (inv.sms) {
      this.toast.warning(title, 'The SMS could not be sent. Send it again or use WhatsApp.');
    } else {
      this.toast.success(title, `Share the code ${inv.token} with ${inv.name}.`);
    }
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

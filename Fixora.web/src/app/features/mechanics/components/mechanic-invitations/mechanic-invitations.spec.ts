import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ApiError } from '../../../../core/models/api-error.model';
import { ToastService } from '../../../../shared/services/toast.service';
import type { MechanicInvitation } from '../../models/invitation.model';
import { invitationLink } from '../../models/invitation.model';
import { InvitationsApiService } from '../../services/invitations-api.service';
import { MechanicInvitations } from './mechanic-invitations';

const PENDING: MechanicInvitation = {
  id: 'inv-1', name: 'Kumar', phone: '+94771234567', token: 'A1B2C3D4E5', expiresAt: '2026-12-08T10:00:00Z', status: 'Pending',
};

describe('MechanicInvitations', () => {
  let fixture: ComponentFixture<MechanicInvitations>;
  let el: HTMLElement;
  const api = { list: vi.fn(), create: vi.fn(), revoke: vi.fn() };
  const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = (id: string, value: string) => {
    const input = q(id) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  beforeEach(async () => {
    // jsdom has no <dialog> modal support.
    if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
      HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
    }
    Object.values(api).forEach((f) => f.mockReset());
    Object.values(toast).forEach((f) => f.mockReset());
    api.list.mockReturnValue(of([PENDING, { ...PENDING, id: 'inv-2', name: 'Ravi', status: 'Accepted' }]));
    await TestBed.configureTestingModule({
      imports: [MechanicInvitations],
      providers: [
        { provide: InvitationsApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MechanicInvitations);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('MI-01 lists invitations; only pending ones can be cancelled', () => {
    expect(el.querySelectorAll('[data-testid="inv-row"]').length).toBe(2);
    expect(el.querySelectorAll('[data-testid="inv-revoke"]').length).toBe(1);
  });

  it('MI-02 checks the form before sending', () => {
    type('inv-name', 'Kumar');
    type('inv-phone', '12');
    fixture.componentInstance.send();
    fixture.detectChanges();
    expect(api.create).not.toHaveBeenCalled();
    expect(q('inv-error')?.textContent).toContain('phone number');
  });

  it('MI-03 creates an invite and shows the code to share', () => {
    api.create.mockReturnValue(of(PENDING));
    type('inv-name', ' Kumar ');
    type('inv-phone', '+94771234567');
    fixture.componentInstance.send();
    fixture.detectChanges();
    expect(api.create).toHaveBeenCalledWith({ name: 'Kumar', phone: '+94771234567' });
    expect(q('inv-created')?.textContent).toContain('A1B2C3D4E5');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('MI-04 shows the server message when the invite is refused', () => {
    api.create.mockReturnValue(throwError(() => new ApiError(400, 'BAD_REQUEST', 'Name and phone are required.')));
    type('inv-name', 'Kumar');
    type('inv-phone', '+94771234567');
    fixture.componentInstance.send();
    fixture.detectChanges();
    expect(q('inv-error')?.textContent).toContain('Name and phone are required.');
  });

  it('MI-05 cancelling asks first, then revokes and tells the page', () => {
    api.revoke.mockReturnValue(of(undefined));
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    q('inv-revoke')!.click();
    fixture.detectChanges();
    expect(api.revoke).not.toHaveBeenCalled();
    fixture.componentInstance.confirmRevoke();
    expect(api.revoke).toHaveBeenCalledWith('inv-1');
    expect(changed).toHaveBeenCalled();
  });

  it('MI-06 builds the mechanic app link for the accept screen', () => {
    expect(invitationLink('A1B2C3D4E5', 'http://localhost:5001/')).toBe('http://localhost:5001/#/invite/accept?token=A1B2C3D4E5');
    expect(invitationLink('A1B2C3D4E5', null)).toBeNull();
  });
});

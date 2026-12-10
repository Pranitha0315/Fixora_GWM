import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { SessionService } from '../../../../core/auth/session.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { ToastService } from '../../../../shared/services/toast.service';
import type { WorkshopService, WorkshopSettings } from '../../models/settings.model';
import { settingsProblems } from '../../models/settings.model';
import { SettingsApiService } from '../../services/settings-api.service';
import { Settings } from './settings';

const SETTINGS: WorkshopSettings = {
  name: 'Fixora Peradeniya', phone: '+94 81 238 8000', emergencyPhone: '+94 77 000 0000', address: 'Peradeniya Road',
  openTime: '08:00', closeTime: '18:00', slotMinutes: 30, cancelCutoffHours: 4, etaShiftNotifyMinutes: 15,
  loyaltyEnabled: true, loyaltyPercent: 2, loyaltyCapRupees: 1500, vatPercent: 15,
};
const SERVICE: WorkshopService = { id: 's1', name: 'Full Service', category: 'Maintenance', standardMinutes: 120, basePrice: 9500, active: true };

describe('Settings', () => {
  let fixture: ComponentFixture<Settings>;
  let el: HTMLElement;
  let owner = true;
  const api = { get: vi.fn(), save: vi.fn(), services: vi.fn(), saveService: vi.fn() };
  const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const set = (id: string, value: string, ev = 'input') => {
    const i = q(id) as HTMLInputElement;
    i.value = value;
    i.dispatchEvent(new Event(ev));
  };

  async function setup(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        { provide: SettingsApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: SessionService, useValue: { session: signal({}), hasAnyRole: () => owner, isAuthenticated: () => true } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Settings);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  beforeEach(() => {
    owner = true;
    Object.values(api).forEach((f) => f.mockReset());
    Object.values(toast).forEach((f) => f.mockReset());
    api.get.mockReturnValue(of(SETTINGS));
    api.services.mockReturnValue(of([SERVICE, { ...SERVICE, id: 's2', name: 'Old Wash', active: false }]));
  });

  it('ST-01 shows the saved settings and the services list', async () => {
    await setup();
    expect((q('st-name') as HTMLInputElement).value).toBe('Fixora Peradeniya');
    expect((q('st-percent') as HTMLInputElement).value).toBe('2');
    expect(el.querySelectorAll('[data-testid="st-service-row"]').length).toBe(2);
    expect(el.textContent).toContain('Hidden');
  });

  it('ST-02 the owner saves changed loyalty rules', async () => {
    await setup();
    api.save.mockImplementation((body: WorkshopSettings) => of(body));
    set('st-percent', '3', 'change');
    (q('st-loyalty') as HTMLInputElement).click();
    fixture.detectChanges();
    q('st-save')!.querySelector('button')!.click();
    expect(api.save).toHaveBeenCalledWith({ ...SETTINGS, loyaltyPercent: 3, loyaltyEnabled: false });
    expect(toast.success).toHaveBeenCalled();
  });

  it('ST-03 a manager can look but not save', async () => {
    owner = false;
    await setup();
    expect(q('st-owner-note')).not.toBeNull();
    expect(q('st-save')).toBeNull();
    expect(el.querySelector('fieldset')?.disabled).toBe(true);
  });

  it('ST-04 blocks closing time before opening time', async () => {
    await setup();
    set('st-close', '07:00');
    fixture.detectChanges();
    expect(el.textContent).toContain('Closing time must be after opening time.');
    expect(settingsProblems({ ...SETTINGS, loyaltyPercent: 25 })).toContain('Loyalty discount must be between 0 and 20%.');
  });

  it('ST-05 shows the server answer when saving is refused', async () => {
    await setup();
    api.save.mockReturnValue(throwError(() => new ApiError(403, 'FORBIDDEN', 'Forbidden')));
    fixture.componentInstance.save();
    fixture.detectChanges();
    expect(q('st-save-error')?.textContent).toContain('Only the owner can change workshop settings.');
  });

  it('ST-06 adds a new service', async () => {
    await setup();
    api.saveService.mockReturnValue(of({ ...SERVICE, id: 's3', name: 'AC Check' }));
    q('st-add-service')!.querySelector('button')!.click();
    fixture.detectChanges();
    set('st-svc-name', 'AC Check');
    set('st-svc-minutes', '45', 'change');
    set('st-svc-price', '3500', 'change');
    q('st-svc-save')!.click();
    expect(api.saveService).toHaveBeenCalledWith(null, { name: 'AC Check', category: 'Maintenance', standardMinutes: 45, basePrice: 3500, active: true });
    expect(api.services).toHaveBeenCalledTimes(2);
  });

  it('ST-07 edits an existing service', async () => {
    await setup();
    api.saveService.mockReturnValue(of({ ...SERVICE, basePrice: 9900 }));
    fixture.componentInstance.editService(SERVICE);
    fixture.detectChanges();
    set('st-svc-price', '9900', 'change');
    q('st-svc-save')!.click();
    expect(api.saveService).toHaveBeenCalledWith('s1', { name: 'Full Service', category: 'Maintenance', standardMinutes: 120, basePrice: 9900, active: true });
  });
});

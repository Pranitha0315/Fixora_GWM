import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import type { ControlStatus } from '../../features/control/models/control.model';
import { ControlModeService } from '../../features/control/services/control-mode.service';
import { ControlSwitch } from './control-switch';

const base: ControlStatus = {
  mode: 'Manager',
  effectiveMode: 'Manager',
  reason: 'A manager is online',
  managersOnline: 1,
  autoSince: null,
  autoTakesOverAt: null,
  autoWhenAway: true,
  awayMinutes: 5,
  holdAboveRupees: 0,
  autoBookings: true,
  autoSos: true,
  unseenActions: 0,
  heldWaiting: 0,
  recent: [],
};

describe('ControlSwitch', () => {
  let fixture: ComponentFixture<ControlSwitch>;
  let el: HTMLElement;
  const status = signal<ControlStatus | null>(base);
  const svc = {
    status,
    saving: signal(false),
    error: signal<string | null>(null),
    start: vi.fn(),
    refresh: vi.fn(),
    markSeen: vi.fn(),
    setMode: vi.fn(),
    save: vi.fn(),
  };

  const q = (id: string): HTMLElement | null => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  beforeEach(async () => {
    Object.values(svc).forEach((v) => (typeof v === 'function' && 'mockReset' in v ? v.mockReset() : undefined));
    status.set(base);
    await TestBed.configureTestingModule({
      imports: [ControlSwitch],
      providers: [{ provide: ControlModeService, useValue: svc }],
    }).compileComponents();
    fixture = TestBed.createComponent(ControlSwitch);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('CS-01 starts the service and shows Manager mode', () => {
    expect(svc.start).toHaveBeenCalledOnce();
    expect(q('control-switch')?.textContent).toContain('Manager mode');
    expect(q('control-switch')?.classList).not.toContain('mode-pill--auto');
    expect(q('control-unseen')).toBeNull();
  });

  it('CS-02 shows Auto mode and the count of new Auto actions', () => {
    status.set({ ...base, mode: 'Manager', effectiveMode: 'Auto', reason: 'No manager online for 5 min', unseenActions: 3 });
    fixture.detectChanges();
    expect(q('control-switch')?.textContent).toContain('Auto mode');
    expect(q('control-switch')?.classList).toContain('mode-pill--auto');
    expect(q('control-unseen')?.textContent?.trim()).toBe('3');
  });

  it('CS-03 opening the panel refreshes, marks actions seen and lists them', () => {
    status.set({
      ...base,
      heldWaiting: 1,
      recent: [
        { id: 'a1', at: '2026-12-01T09:30:00', kind: 'proposal.forwarded', title: 'Proposal sent · JC-101', detail: 'Rs 5,700', held: false, seen: false },
        { id: 'a2', at: '2026-12-01T09:31:00', kind: 'held', title: 'Proposal held · JC-102', detail: 'Above the limit', held: true, seen: false },
      ],
    });
    q('control-switch')!.click();
    fixture.detectChanges();
    expect(svc.refresh).toHaveBeenCalledOnce();
    expect(svc.markSeen).toHaveBeenCalledOnce();
    expect(q('control-reason')?.textContent).toContain('A manager is online');
    expect(q('control-held')?.textContent).toContain('1 item(s) wait for you');
    expect(el.querySelectorAll('.mode-list li').length).toBe(2);
    expect(el.querySelector('.mode-list li.held')?.textContent).toContain('JC-102');
  });

  it('CS-04 choosing Auto mode asks the service to switch', () => {
    q('control-switch')!.click();
    fixture.detectChanges();
    q('mode-auto')!.click();
    expect(svc.setMode).toHaveBeenCalledWith('Auto');
    expect(q('mode-manager')?.getAttribute('aria-checked')).toBe('true');
  });

  it('CS-05 saving the rules sends the edited values with the chosen mode', () => {
    q('control-switch')!.click();
    fixture.detectChanges();
    const minutes = el.querySelector<HTMLInputElement>('input[aria-label="Minutes"]')!;
    minutes.value = '10';
    minutes.dispatchEvent(new Event('change'));
    const rupees = el.querySelector<HTMLInputElement>('input[aria-label="Rupees"]')!;
    rupees.value = '50000';
    rupees.dispatchEvent(new Event('change'));
    q('control-save')!.click();
    expect(svc.save).toHaveBeenCalledWith({
      mode: 'Manager', autoWhenAway: true, awayMinutes: 10, holdAboveRupees: 50000, autoBookings: true, autoSos: true,
    });
  });

  it('CS-06 Escape and an outside click close the panel', () => {
    q('control-switch')!.click();
    fixture.detectChanges();
    expect(q('control-panel')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(q('control-panel')).toBeNull();

    q('control-switch')!.click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(q('control-panel')).toBeNull();
  });
});

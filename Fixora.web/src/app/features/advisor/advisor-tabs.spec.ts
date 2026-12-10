import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../core/auth/session.service';
import { BrainCircuitIcon } from '../../shared/components/brain-circuit-icon/brain-circuit-icon';
import { Advisor } from './pages/advisor/advisor';
import { AdvisorApiService } from './services/advisor-api.service';
import { AdvisorStateService } from './services/advisor-state.service';
import { briefing, makeSession } from './testing/advisor.fixtures';

describe('Smart Advisor three-tab layout (mocked API)', () => {
  afterEach(() => TestBed.resetTestingModule());

  function create() {
    const api = { getBriefing: vi.fn(() => of(briefing())), act: vi.fn(), ask: vi.fn() };
    TestBed.configureTestingModule({
      imports: [Advisor],
      providers: [AdvisorStateService, { provide: AdvisorApiService, useValue: api }, provideRouter([])],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    const fixture = TestBed.createComponent(Advisor);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, api };
  }
  const panel = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`#advisor-panel-${id}`)!;

  it('shows three tabs with Advisor Chat selected by default', () => {
    const { el } = create();
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('[role=tab]'));
    expect(tabs.map((t) => t.textContent!.trim())).toEqual(['Advisor Chat', 'Weekly Briefing', 'Quick Actions']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(panel(el, 'chat').hidden).toBe(false);
    expect(panel(el, 'briefing').hidden).toBe(true);
    expect(panel(el, 'actions').hidden).toBe(true);
  });

  it('shows the welcome state with four suggestion cards and the exact icon', () => {
    const { el } = create();
    expect(el.querySelector('[data-testid="welcome"]')?.textContent).toContain('How can I help you today?');
    expect(el.textContent).toContain('Get insights about your workshop.');
    expect(el.querySelectorAll('.cards .chip').length).toBe(4);
    expect(el.querySelector('[data-testid="chat-privacy"]')).toBeTruthy();
    expect(el.querySelectorAll('[data-testid="brain-circuit-icon"]').length).toBeGreaterThan(0);
  });

  it('switches tabs by click and keyboard, one panel visible at a time', () => {
    const { fixture, el } = create();
    el.querySelectorAll<HTMLElement>('[role=tab]')[1].click();
    fixture.detectChanges();
    expect(panel(el, 'briefing').hidden).toBe(false);
    expect(panel(el, 'chat').hidden).toBe(true);
    const list = el.querySelector('[role=tablist]')!;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(panel(el, 'actions').hidden).toBe(false);
    expect(panel(el, 'actions').textContent).toContain('Finance demo (mock)');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    fixture.detectChanges();
    expect(panel(el, 'chat').hidden).toBe(false);
  });

  it('keeps the briefing loaded when switching tabs (no extra request)', () => {
    const { fixture, el, api } = create();
    el.querySelectorAll<HTMLElement>('[role=tab]')[1].click();
    fixture.detectChanges();
    el.querySelectorAll<HTMLElement>('[role=tab]')[0].click();
    fixture.detectChanges();
    expect(api.getBriefing).toHaveBeenCalledTimes(1);
    expect(panel(el, 'briefing').querySelector('[data-testid="briefing"]')).toBeTruthy();
  });
});

describe('BrainCircuitIcon', () => {
  it('renders the official Lucide brain-circuit geometry', () => {
    TestBed.configureTestingModule({ imports: [BrainCircuitIcon] });
    const f = TestBed.createComponent(BrainCircuitIcon);
    f.detectChanges();
    const svg = (f.nativeElement as HTMLElement).querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke-linecap')).toBe('round');
    expect(svg.querySelectorAll('path').length).toBe(8);
    expect(svg.querySelectorAll('circle').length).toBe(4);
    expect(svg.querySelector('path[d="M6.294 6.294A3 3 0 1112 5v13a4 4 0 11-7.967-.518"]')).toBeTruthy();
    expect((f.nativeElement as HTMLElement).style.color).toBeTruthy();
  });
});

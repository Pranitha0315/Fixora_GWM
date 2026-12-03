import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { API_CONFIG, DEFAULT_API_CONFIG } from '../../core/config/api.config';
import { AdvisorFab } from './advisor-fab';

@Component({ standalone: true, template: '' })
class Blank {}

describe('AdvisorFab', () => {
  let fixture: ComponentFixture<AdvisorFab>;
  let el: HTMLElement;
  let router: Router;
  let http: HttpTestingController;

  const fab = (): HTMLButtonElement | null =>
    el.querySelector<HTMLButtonElement>('[data-testid="advisor-fab"]');
  const panel = (): HTMLElement | null =>
    el.querySelector<HTMLElement>('[data-testid="advisor-fab-panel"]');
  const greeting = (): HTMLElement | null =>
    el.querySelector<HTMLElement>('[data-testid="advisor-fab-greeting"]');

  async function setup(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [AdvisorFab],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { ...DEFAULT_API_CONFIG, baseUrl: 'https://api.example.test' } },
        provideRouter([
          { path: 'dashboard', component: Blank },
          { path: 'advisor', component: Blank },
        ]),
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    await router.navigateByUrl('/dashboard');
    fixture = TestBed.createComponent(AdvisorFab);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  describe('launcher and panel', () => {
    beforeEach(async () => {
      await setup();
      await fixture.whenStable();
    });

    it('FAB-01 shows the floating assistant on normal pages', () => {
      expect(fab()).not.toBeNull();
      expect(fab()?.querySelector('[data-testid="brain-circuit-icon"]')).not.toBeNull();
      expect(fab()?.getAttribute('aria-expanded')).toBe('false');
      expect(panel()).toBeNull();
    });

    it('FAB-02 opens and closes the chat panel', () => {
      fab()!.click();
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
      expect(el.querySelector('app-advisor-chat')).not.toBeNull();
      expect(fab()?.getAttribute('aria-expanded')).toBe('true');

      el.querySelector<HTMLButtonElement>('[data-testid="advisor-fab-close"]')!.click();
      fixture.detectChanges();

      expect(panel()).toBeNull();
    });

    it('FAB-03 closes with Escape', () => {
      fab()!.click();
      fixture.detectChanges();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(panel()).toBeNull();
    });

    it('FAB-04 is hidden on the Smart Advisor page', async () => {
      await router.navigateByUrl('/advisor');
      fixture.detectChanges();

      expect(fab()).toBeNull();
    });
  });

  describe('greeting', () => {
    beforeEach(async () => {
      vi.useFakeTimers();
      await setup();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('FAB-05 greets once with a fallback tip, then hides it', () => {
      http.expectOne((r) => r.url.endsWith('/briefing')).flush('fail', { status: 500, statusText: 'Server Error' });

      expect(greeting()).toBeNull();

      vi.advanceTimersByTime(1600);
      fixture.detectChanges();

      expect(greeting()?.textContent).toContain("Ask me about today's bookings");

      vi.advanceTimersByTime(9100);
      fixture.detectChanges();

      expect(greeting()).toBeNull();
    });

    it('FAB-06 clicking the greeting opens the chat', () => {
      http.expectOne((r) => r.url.endsWith('/briefing')).flush('fail', { status: 500, statusText: 'Server Error' });
      vi.advanceTimersByTime(1600);
      fixture.detectChanges();

      greeting()!.querySelector<HTMLButtonElement>('.greeting-body')!.click();
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
      expect(greeting()).toBeNull();
    });
  });
});

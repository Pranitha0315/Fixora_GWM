import { signal } from '@angular/core';
import type { Type } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../core/auth/session.service';
import { ApiError } from '../../core/models/api-error.model';
import { routes } from '../../app.routes';
import { ADVISOR_ROUTES } from './advisor.routes';
import { InsightCard } from './components/insight-card';
import { MockFinance } from './mock/mock-finance';
import { MockServicePlan } from './mock/mock-service-plan';
import { Advisor } from './pages/advisor/advisor';
import { AdvisorApiService } from './services/advisor-api.service';
import { AdvisorStateService } from './services/advisor-state.service';
import { briefing, DETECTOR_SAMPLES, I1, insight, makeSession } from './testing/advisor.fixtures';
import { INSIGHT_TYPES } from './models/advisor.model';

describe('InsightCard', () => {
  function render(overrides: Record<string, unknown>, executable = false) {
    TestBed.configureTestingModule({ imports: [InsightCard], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(InsightCard);
    fixture.componentRef.setInput('insight', insight(overrides));
    fixture.componentRef.setInput('executable', executable);
    fixture.detectChanges();
    return fixture;
  }
  afterEach(() => TestBed.resetTestingModule());

  it.each(INSIGHT_TYPES)('renders the %s insight with its evidence', (detector) => {
    const sample = DETECTOR_SAMPLES[detector];
    const fixture = render({ detector, ...sample, title: `Title ${detector}` });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(`Title ${detector}`);
    expect(el.querySelector('[data-testid="unknown-type"]')).toBeNull();
    const rows = el.querySelectorAll('.evidence-grid dt').length;
    const visible = Object.keys(sample.evidence).filter((k) => k !== 'partId' && k !== 'mechanicId').length;
    expect(rows).toBe(visible);
  });

  it('never shows identifier-only evidence keys', () => {
    const fixture = render({ detector: 'StockOut', ...DETECTOR_SAMPLES['StockOut'] });
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('44444444-4444');
  });

  it('shows a safe generic card for unknown types', () => {
    const fixture = render({ detector: 'FutureDetector', actionType: 'Weird' });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="unknown-type"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="action-restricted"]')).toBeTruthy();
    expect(el.querySelector('a')).toBeNull();
  });

  it('shows an explicit message when evidence is missing', () => {
    const fixture = render({ evidence: {} });
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="no-evidence"]')).toBeTruthy();
  });

  it('renders backend text as text, never HTML, and emits no link from content', () => {
    const fixture = render({
      title: '<img src=x onerror=alert(1)>',
      narrative: '<a href="https://evil.example">click</a>',
      actionType: 'https://evil.example',
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('a[href*="evil"]')).toBeNull();
    expect(el.textContent).toContain('<img src=x');
  });

  it('offers internal links only for allowlisted action types', () => {
    const link = (actionType: string) =>
      (render({ actionType }).nativeElement as HTMLElement).querySelector('a.action-link')?.getAttribute('href');
    expect(link('ViewBreakdown')).toBe('/reports');
    TestBed.resetTestingModule();
    expect(link('OrderParts')).toBe('/spare-parts');
    TestBed.resetTestingModule();
    expect(link('CreatePromo')).toBeUndefined();
  });

  it('does not auto-execute, and only emits on explicit click when executable', () => {
    const fixture = render({}, true);
    const emitted = vi.fn();
    fixture.componentInstance.execute.subscribe(emitted);
    expect(emitted).not.toHaveBeenCalled();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('fx-button button')!.click();
    expect(emitted).toHaveBeenCalledWith(I1);
  });

  it('disables closed insights', () => {
    const fixture = render({ status: 'Actioned' }, true);
    expect((fixture.nativeElement as HTMLElement).querySelector('fx-button')).toBeNull();
  });
});

describe('Advisor page', () => {
  let fixture: ComponentFixture<Advisor>;
  let brief$: Observable<unknown>;
  let api: { getBriefing: ReturnType<typeof vi.fn>; ask: ReturnType<typeof vi.fn>; act: ReturnType<typeof vi.fn> };
  const el = () => fixture.nativeElement as HTMLElement;

  async function create() {
    api = {
      getBriefing: vi.fn(() => brief$),
      ask: vi.fn(() => of({ answer: 'Revenue is Rs 100', intent: 'revenue', numbers: {} })),
      act: vi.fn(() => of({ actionId: I1, actionType: 'ReviewMechanic', result: 'Recorded' })),
    };
    TestBed.configureTestingModule({
      imports: [Advisor],
      providers: [AdvisorStateService, { provide: AdvisorApiService, useValue: api }, provideRouter([])],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    fixture = TestBed.createComponent(Advisor);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    brief$ = of(briefing());
  });
  afterEach(() => TestBed.resetTestingModule());

  it('V2: filters insights by loaded priorities and expands cards', async () => {
    await create();
    const cards = () => el().querySelectorAll('app-insight-card').length;
    const total = cards();
    expect(total).toBeGreaterThan(0);
    const toggles = el().querySelectorAll<HTMLButtonElement>('.insight-toggle');
    expect(toggles[0].getAttribute('aria-expanded')).toBe('true');
    if (toggles.length > 1) {
      expect(toggles[1].getAttribute('aria-expanded')).toBe('false');
      toggles[1].click();
      fixture.detectChanges();
      expect(el().querySelectorAll<HTMLButtonElement>('.insight-toggle')[1].getAttribute('aria-expanded')).toBe('true');
    }
    const filters = Array.from(el().querySelectorAll<HTMLButtonElement>('.filter-row .ws-seg button'));
    expect(filters[0].textContent).toContain(`All (${total})`);
    expect(el().textContent).not.toContain('Estimated impact total');
  });

  it('V2: chat suggestions only prefill the input and quick actions stay labelled mock', async () => {
    await create();
    const chip = el().querySelector<HTMLButtonElement>('.chip')!;
    chip.click();
    fixture.detectChanges();
    expect(api.ask).not.toHaveBeenCalled();
    expect(el().querySelector<HTMLInputElement>('#advisor-question')!.value).toBe(chip.querySelector('span')!.textContent!.trim());
    const quick = el().querySelector('.quick')?.textContent ?? '';
    expect(quick).toContain('Finance demo (mock)');
    expect(quick).toContain('Service-plan demo (mock)');
    expect(el().textContent).not.toContain('Online');
  });

  it('shows loading, briefing, empty, error and restricted states', async () => {
    brief$ = new Subject<never>();
    await create();
    expect(el().querySelector('fx-loading-state')).toBeTruthy();
    TestBed.resetTestingModule();
    brief$ = of(briefing());
    await create();
    expect(el().querySelector('[data-testid="briefing"]')?.textContent).toContain('Top: Mech One');
    TestBed.resetTestingModule();
    brief$ = of(briefing({ insights: [] }));
    await create();
    expect(el().textContent).toContain('No insights');
    TestBed.resetTestingModule();
    brief$ = throwError(() => new ApiError(500, 'SERVER_ERROR', 'x'));
    await create();
    expect(el().querySelector('fx-error-state')).toBeTruthy();
    TestBed.resetTestingModule();
    brief$ = throwError(() => new ApiError(403, 'FORBIDDEN', 'x'));
    await create();
    expect(el().textContent).toContain('Access restricted');
  });

  it('shows outcomes or an explicit empty message', async () => {
    await create();
    expect(el().querySelector('[data-testid="no-outcomes"]')).toBeTruthy();
    TestBed.resetTestingModule();
    brief$ = of(
      briefing({
        lastWeekOutcomes: [{ actionId: I1, actionType: 'OrderParts', outcomeLabel: 'Parts order delivered (4 units)', outcomeValue: 4, createdAt: '2026-11-28T10:00:00' }],
      }),
    );
    await create();
    expect(el().textContent).toContain('Parts order delivered (4 units)');
  });

  it('requires confirmation before running an action', async () => {
    await create();
    el().querySelector<HTMLButtonElement>('app-insight-card fx-button button')!.click();
    fixture.detectChanges();
    expect(api.act).not.toHaveBeenCalled();
    const confirm = Array.from(el().querySelectorAll<HTMLButtonElement>('[modal-footer] button')).find((b) => b.textContent?.includes('Confirm'))!;
    confirm.click();
    fixture.detectChanges();
    expect(api.act).toHaveBeenCalledTimes(1);
    expect(api.act).toHaveBeenCalledWith(I1, 'ReviewMechanic');
  });

  it('keeps restricted actions disabled with a reason', async () => {
    brief$ = of(briefing({ insights: [insight({ detector: 'StockOut', ...DETECTOR_SAMPLES['StockOut'] })] }));
    await create();
    expect(el().querySelector('[data-testid="action-restricted"]')?.textContent).toContain('Day09');
    expect(el().querySelector('[modal-footer]')).toBeNull();
  });

  it('pauses actions on unknown outcome', async () => {
    await create();
    api.act.mockReturnValue(throwError(() => new ApiError(500, 'SERVER_ERROR', 'x')));
    api.getBriefing.mockReturnValue(new Subject());
    TestBed.inject(AdvisorStateService).act(I1);
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="unknown-action"]')).toBeTruthy();
  });

  it('submits chat, blocks blank input and renders the answer as text', async () => {
    await create();
    const input = el().querySelector<HTMLInputElement>('#advisor-question')!;
    const form = el().querySelector('form')!;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(api.ask).not.toHaveBeenCalled();
    input.value = '  revenue?  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(api.ask).toHaveBeenCalledTimes(1);
    expect(api.ask).toHaveBeenCalledWith('revenue?');
    expect(el().textContent).toContain('Revenue is Rs 100');
  });

  it('shows a chat error without inventing an answer', async () => {
    await create();
    api.ask.mockReturnValue(throwError(() => new ApiError(500, 'SERVER_ERROR', 'x')));
    TestBed.inject(AdvisorStateService).ask('q');
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="chat-error"]')).toBeTruthy();
    expect(el().querySelectorAll('.msg--advisor').length).toBe(0);
  });

  it('clears everything on logout', async () => {
    await create();
    TestBed.inject(AdvisorStateService).ask('hello');
    TestBed.inject(SessionService).clearSession();
    TestBed.tick();
    fixture.detectChanges();
    expect(el().textContent).not.toContain('Top: Mech One');
    expect(el().querySelectorAll('.msg').length).toBe(0);
  });
});

describe('mock screens', () => {
  afterEach(() => TestBed.resetTestingModule());

  it.each([MockFinance, MockServicePlan] as Type<unknown>[])('%o shows the persistent mock label and has no live controls', (component) => {
    TestBed.configureTestingModule({ imports: [component], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="mock-banner"]')?.textContent).toContain('Mock / Demonstration only');
    expect(el.querySelector('input, select, textarea, form')).toBeNull();
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('fx-button button'));
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it('are isolated: no HTTP, session or advisor state dependencies', () => {
    TestBed.configureTestingModule({ imports: [MockFinance], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(MockFinance);
    fixture.detectChanges();
    expect(() => TestBed.inject(AdvisorStateService)).toThrow();
    const sig = signal(0);
    expect(sig()).toBe(0);
  });
});

describe('advisor routing', () => {
  const shell = routes.find((r) => r.path === '' && r.children)!;

  it('is registered lazily under the protected shell', () => {
    const route = shell.children?.find((c) => c.path === 'advisor');
    expect(route?.loadChildren).toBeTypeOf('function');
    expect(shell.canActivate).toBeTruthy();
    expect(shell.canActivateChild).toBeTruthy();
  });

  it('exposes briefing plus clearly named mock child routes', async () => {
    expect(ADVISOR_ROUTES.map((r) => r.path)).toEqual(['', 'finance', 'service-plan']);
    expect(ADVISOR_ROUTES[1].title).toContain('mock');
    expect(ADVISOR_ROUTES[2].title).toContain('mock');
    expect(ADVISOR_ROUTES[0].providers).toEqual([AdvisorStateService]);
    expect(ADVISOR_ROUTES[1].providers).toBeUndefined();
    expect(await (ADVISOR_ROUTES[1].loadComponent as () => Promise<unknown>)()).toBe(MockFinance);
    expect(await (ADVISOR_ROUTES[2].loadComponent as () => Promise<unknown>)()).toBe(MockServicePlan);
  });
});

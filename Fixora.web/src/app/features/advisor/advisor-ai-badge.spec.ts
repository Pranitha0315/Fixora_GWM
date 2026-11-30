import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionService } from '../../core/auth/session.service';
import { AdvisorChat } from './components/advisor-chat';
import { AdvisorApiService } from './services/advisor-api.service';
import { AdvisorStateService } from './services/advisor-state.service';
import { validateChatAnswer } from './utils/advisor-response.validator';
import { makeSession } from '../sos/testing/sos.fixtures';

/** All answers here are synthetic mocks. No Gemini or network call is made. */
describe('Smart Advisor intent validation', () => {
  it('keeps every intent the backend can return', () => {
    for (const intent of ['ai', 'mechanic', 'revenue', 'slots', 'stock', 'unknown']) {
      expect(validateChatAnswer({ answer: 'x', intent, numbers: {} }).intent).toBe(intent);
    }
  });

  it('maps unknown, odd or hostile intents to "unknown", never to "ai"', () => {
    for (const intent of ['AI', 'Ai ', 'gemini', 'ai<script>', 'top-services', 'a'.repeat(500)]) {
      expect(validateChatAnswer({ answer: 'x', intent, numbers: {} }).intent).toBe('unknown');
    }
  });
});

it('still rejects an empty intent as an invalid response', () => {
  expect(() => validateChatAnswer({ answer: 'x', intent: '', numbers: {} })).toThrow();
});

describe('Smart Advisor AI answer badge (mocked responses)', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function ask(intent: string, answer = 'Revenue is Rs 100') {
    const api = { getBriefing: vi.fn(), act: vi.fn(), ask: vi.fn(() => of(validateChatAnswer({ answer, intent, numbers: {} }))) };
    TestBed.configureTestingModule({
      imports: [AdvisorChat],
      providers: [AdvisorStateService, { provide: AdvisorApiService, useValue: api }, provideRouter([])],
    });
    TestBed.inject(SessionService).setSession(makeSession());
    const fixture = TestBed.createComponent(AdvisorChat);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('#advisor-question')!;
    input.value = 'how is revenue?';
    input.dispatchEvent(new Event('input'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    return el;
  }

  it('shows the badge only for an ai intent', async () => {
    const el = await ask('ai', 'Synthetic AI text');
    expect(el.querySelector('[data-testid="ai-badge"]')?.textContent).toContain('AI answer');
    expect(el.textContent).toContain('Synthetic AI text');
    expect(el.textContent).not.toContain('Gemini');
  });

  it('shows no badge for template intents', async () => {
    for (const intent of ['revenue', 'stock', 'slots', 'mechanic', 'unknown']) {
      TestBed.resetTestingModule();
      const el = await ask(intent);
      expect(el.querySelector('[data-testid="ai-badge"]'), intent).toBeNull();
    }
  });

  it('shows no badge for an unrecognised intent value', async () => {
    const el = await ask('gemini-pro');
    expect(el.querySelector('[data-testid="ai-badge"]')).toBeNull();
  });

  it('renders AI text as plain text', async () => {
    const el = await ask('ai', '<img src=x onerror=alert(1)>');
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img src=x');
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Sidebar } from '../sidebar/sidebar';
import { throwError } from 'rxjs';
import { vi } from 'vitest';

import { ManagerShell } from './manager-shell';
import { AUTH_GATEWAY } from '../../core/auth/auth-gateway';
import { API_CONFIG, DEFAULT_API_CONFIG } from '../../core/config/api.config';
import type { AuthGateway } from '../../core/auth/auth-gateway';

describe('ManagerShell', () => {
  let component: ManagerShell;
  let fixture: ComponentFixture<ManagerShell>;

  const gateway: AuthGateway = {
    login: vi.fn(() =>
      throwError(() =>
        new Error('Unexpected login request in shell test'),
      ),
    ),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManagerShell],
      providers: [
        provideRouter([]),
        { provide: API_CONFIG, useValue: { ...DEFAULT_API_CONFIG, baseUrl: 'https://api.example.test' } },
        {
          provide: AUTH_GATEWAY,
          useValue: gateway,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ManagerShell);
    component = fixture.componentInstance;

    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(gateway.login).not.toHaveBeenCalled();
  });

  it('shows the menu toggle and skip link', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.menu-toggle')).not.toBeNull();
    expect(el.querySelector('a.skip-link')?.getAttribute('href')).toBe('#main-content');
  });

  it('collapses the desktop sidebar via the toggle', () => {
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.menu-toggle')!.click();
    fixture.detectChanges();
    expect(component.collapsed()).toBe(true);
    expect(el.querySelector('.manager-shell--collapsed')).not.toBeNull();
    expect(el.querySelector('.sidebar--collapsed')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('.menu-toggle')!.click();
    fixture.detectChanges();
    expect(component.collapsed()).toBe(false);
  });

  it('closes the mobile drawer on Escape and on navigation', () => {
    component.drawerOpen.set(true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.manager-backdrop')).not.toBeNull();
    component.onEscape();
    fixture.detectChanges();
    expect(component.drawerOpen()).toBe(false);
    expect(el.querySelector('.manager-backdrop')).toBeNull();

    component.drawerOpen.set(true);
    fixture.detectChanges();
    fixture.debugElement.query(By.directive(Sidebar)).componentInstance.navigated.emit();
    fixture.detectChanges();
    expect(component.drawerOpen()).toBe(false);
  });
});

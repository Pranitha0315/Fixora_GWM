import { SessionService } from '../../../../core/auth/session.service';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { API_CONFIG } from '../../../../core/config/api.config';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Inventory } from './inventory';

describe('Inventory', () => {
  let component: Inventory;
  let fixture: ComponentFixture<Inventory>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Inventory],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
      ],
    }).compileComponents();

    TestBed.inject(SessionService).setSession({ accessToken: 'manager-test-token', expiresAt: Date.now() + 3600000, user: { id: 'mgr-test', displayName: 'Test Manager', email: 'manager@fixora.test', roles: ['Manager'] } });
    fixture = TestBed.createComponent(Inventory);
    component = fixture.componentInstance;
    fixture.detectChanges();
    const request = TestBed.inject(HttpTestingController).expectOne('https://api.fixora.test/api/v1/manager/inventory/parts');
    expect(request.request.method).toBe('GET');
    request.flush([]);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('rejects requests after logout', () => {
    TestBed.inject(SessionService).clearSession();
    fixture.componentInstance.loadParts();
    TestBed.inject(HttpTestingController).expectNone('https://api.fixora.test/api/v1/manager/inventory/parts');
  });

  it('cancels pending parts request on logout', () => {
    fixture.componentInstance.loadParts();
    const request = TestBed.inject(HttpTestingController).expectOne('https://api.fixora.test/api/v1/manager/inventory/parts');
    TestBed.inject(SessionService).clearSession();
    TestBed.flushEffects();
    expect(request.cancelled).toBe(true);
  });

  it('cancels pending parts request on component destruction', () => {
    fixture.componentInstance.loadParts();
    const request = TestBed.inject(HttpTestingController).expectOne('https://api.fixora.test/api/v1/manager/inventory/parts');
    fixture.destroy();
    expect(request.cancelled).toBe(true);
  });
});

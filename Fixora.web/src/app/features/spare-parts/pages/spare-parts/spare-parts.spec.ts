import { SessionService } from '../../../../core/auth/session.service';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { API_CONFIG } from '../../../../core/config/api.config';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SpareParts } from './spare-parts';

describe('SpareParts', () => {
  let component: SpareParts;
  let fixture: ComponentFixture<SpareParts>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SpareParts],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_CONFIG, useValue: { baseUrl: 'https://api.fixora.test' } },
      ],
    }).compileComponents();

    TestBed.inject(SessionService).setSession({ accessToken: 'manager-test-token', expiresAt: Date.now() + 3600000, user: { id: 'mgr-test', displayName: 'Test Manager', email: 'manager@fixora.test', roles: ['Manager'] } });
    fixture = TestBed.createComponent(SpareParts);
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
  it('blocks inventory writes while backend safety is unverified', () => {
    const part = { id: 'p1', sku: 'S', name: 'Filter', category: '', quantity: 10, reorderLevel: 3, unitCost: 10, sellPrice: 20, low: false, daysLeft: 99 };
    component.openCreatePart();
    component.openEditPart(part);
    component.openAdjustStock(part);
    component.openPlaceOrder(part);
    component.submitPart();
    component.submitAdjust();
    component.submitOrder();
    component.markDelivered({ id: 'o1', partId: 'p1', partName: 'Filter', qty: 1, dealer: 'D', unitCost: 10, status: 'Placed', createdAt: '2026-11-29T00:00:00Z', deliveredAt: null });
    expect(component.showPartForm()).toBe(false);
    expect(component.showAdjustForm()).toBe(false);
    expect(component.showOrderForm()).toBe(false);
    TestBed.inject(HttpTestingController).expectNone(r => r.method !== 'GET');
  });
  it('rejects fractional stock and whitespace names', () => {
    component.partForm.patchValue({ name: '   ', quantity: 1.5 });
    expect(component.partForm.controls.name.invalid).toBe(true);
    expect(component.partForm.controls.quantity.invalid).toBe(true);
  });
  it('cancels pending orders on logout', () => {
    component.loadOrders();
    const request = TestBed.inject(HttpTestingController).expectOne('https://api.fixora.test/api/v1/manager/inventory/orders');
    TestBed.inject(SessionService).clearSession();
    TestBed.flushEffects();
    expect(request.cancelled).toBe(true);
  });
});

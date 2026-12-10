import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { Bookings } from './bookings';
import { BookingActionApiService } from '../../services/booking-action-api.service';
import { BookingApiService } from '../../services/booking-api.service';
import { ToastService } from '../../../../shared/services/toast.service';
import type { Booking, BookingPage } from '../../models/booking.model';

const booking = (id: string, name: string): Booking => ({
  id,
  customerId: '10000000-0000-4000-8000-000000000002',
  customerName: name,
  vehicleId: '10000000-0000-4000-8000-000000000003',
  vehicleLabel: 'Test Vehicle',
  serviceId: '10000000-0000-4000-8000-000000000004',
  serviceName: 'General Service',
  slotStart: '2026-12-05T04:30:00Z',
  slotEnd: '2026-12-05T05:30:00Z',
  status: 'Requested',
  source: 'App',
  jobCardId: null,
  bayId: null,
  bayName: null,
  mechanicId: null,
  mechanicName: null,
  notes: null,
  managerNote: null,
  promoCode: null,
  declineReason: null,
  createdAt: '2026-12-04T04:30:00Z',
});

const A = booking('10000000-0000-4000-8000-0000000000a1', 'Kavitha');
const B = booking('10000000-0000-4000-8000-0000000000b2', 'Arun');

describe('Bookings opened from a notification (?open=<id>)', () => {
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let requests: number;
  const toast = { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn(), show: vi.fn() };

  // jsdom has no <dialog> modal API; the details panel uses it.
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    proto['showModal'] ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    proto['close'] ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
  });

  async function create(open: string | null) {
    params = new BehaviorSubject(convertToParamMap(open ? { open } : {}));
    requests = 0;
    toast.info.mockClear();
    await TestBed.configureTestingModule({
      imports: [Bookings],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParamMap: params.asObservable() } },
        { provide: ToastService, useValue: toast },
        { provide: BookingActionApiService, useValue: {} },
        {
          provide: BookingApiService,
          useValue: {
            getBookings: () => {
              requests++;
              const page: BookingPage = { items: [A, B], page: 1, pageSize: 50, total: 2 } as BookingPage;
              return of(page);
            },
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Bookings);
    fixture.detectChanges();
    return fixture;
  }

  it('BO-01 opens the booking named in the link once the list loads', async () => {
    const fixture = await create(B.id);
    expect(requests).toBe(1);
    expect(fixture.componentInstance.selectedBooking()?.id).toBe(B.id);
  });

  it('BO-02 opens nothing without a link', async () => {
    const fixture = await create(null);
    expect(requests).toBe(1);
    expect(fixture.componentInstance.selectedBooking()).toBeNull();
  });

  it('BO-03 says so when the booking is not on the loaded page', async () => {
    const fixture = await create('10000000-0000-4000-8000-0000000000ff');
    expect(fixture.componentInstance.selectedBooking()).toBeNull();
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it('BO-04 reloads and opens when a link is clicked while already on Bookings', async () => {
    const fixture = await create(null);
    params.next(convertToParamMap({ open: A.id }));
    expect(requests).toBe(2);
    expect(fixture.componentInstance.selectedBooking()?.id).toBe(A.id);
  });
});

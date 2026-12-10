import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';

import type {
  OnInit,
  TemplateRef,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { defer, finalize } from 'rxjs';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Input } from '../../../../shared/components/input/input';
import { Select } from '../../../../shared/components/select/select';

import { ApiError } from '../../../../core/models/api-error.model';

import { Button } from '../../../../shared/components/button/button';
import { DataTable } from '../../../../shared/components/data-table/data-table';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { Modal } from '../../../../shared/components/modal/modal';
import { ConfirmationDialog } from '../../../../shared/components/confirmation-dialog/confirmation-dialog';
import type { ConfirmationTone } from '../../../../shared/components/confirmation-dialog/confirmation-dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import type {
  DataTableAction,
  DataTableActionEvent,
  DataTableCellContext,
  DataTableColumn,
  DataTableFilterOption,
} from '../../../../shared/components/data-table/data-table.models';

import type {
  StatusBadgeTone,
} from '../../../../shared/components/status-badge/status-badge';

import {
  BOOKING_STATUSES,
} from '../../models/booking.model';

import type {
  Booking,
  BookingList,
  BookingStatus,
} from '../../models/booking.model';

import { BookingApiService } from '../../services/booking-api.service';
import { BookingActionApiService } from '../../services/booking-action-api.service';
import type { BookingStatusAction } from '../../services/booking-action-api.service';
import { ConfirmBooking } from '../../components/confirm-booking/confirm-booking';
import { RejectBooking } from '../../components/reject-booking/reject-booking';
import { RescheduleBooking } from '../../components/reschedule-booking/reschedule-booking';
import { AssignBooking } from '../../components/assign-booking/assign-booking';
import { WalkInBooking } from '../../components/walk-in-booking/walk-in-booking';
import { BookingCalendar } from '../../components/booking-calendar/booking-calendar';
import type { JobSummaryDto } from '../../models/booking-support.model';
import { ToastService } from '../../../../shared/services/toast.service';

import {
  BookingResponseError,
} from '../../utils/booking-response.validator';

const STATUS_TONES: Record<BookingStatus, StatusBadgeTone> = {
  Requested: 'warning',
  Confirmed: 'info',
  Declined: 'danger',
  Cancelled: 'neutral',
  CheckedIn: 'primary',
  Completed: 'success',
  NoShow: 'danger',
};

const COLUMNS: readonly DataTableColumn<Booking>[] = [
  {
    key: 'customer',
    header: 'Customer',
    value: row => row.customerName,
    sortable: true,
  },
  {
    key: 'vehicle',
    header: 'Vehicle',
    value: row => row.vehicleLabel,
    sortable: true,
  },
  {
    key: 'service',
    header: 'Service',
    value: row => row.serviceName,
    sortable: true,
  },
  {
    key: 'slotStart',
    header: 'Appointment',
    value: row => row.slotStart,
    sortable: true,
  },
  {
    key: 'mechanic',
    header: 'Mechanic',
    value: row => row.mechanicName,
    sortable: true,
  },
  {
    key: 'bay',
    header: 'Bay',
    value: row => row.bayName,
    sortable: true,
  },
  {
    key: 'status',
    header: 'Status',
    value: row => row.status,
    sortable: true,
  },
];

@Component({
  imports: [
    Button,
    DataTable,
    StatusBadge,
    LoadingState,
    ErrorState,
    Modal,
    DatePipe,
    FormsModule,
    Input,
    Select,
    ConfirmBooking,
    RejectBooking,
    RescheduleBooking,
    AssignBooking,
    WalkInBooking,
    BookingCalendar,
    ConfirmationDialog,
    RouterLink,
  ],
  selector: 'app-bookings',
  styleUrl: './bookings.scss',
  templateUrl: './bookings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bookings implements OnInit {
  private readonly bookingApi = inject(BookingApiService);
  private readonly actionApi = inject(BookingActionApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });
  /** Booking to open once the list loads (from a notification: /bookings?open=<id>). */
  private pendingOpenId: string | null = null;
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly bookings = signal<BookingList>([]);

  readonly pageSize = 10;
  readonly currentPage = signal(1);
  readonly totalRecords = signal(0);

  readonly selectedDate = signal('');
  readonly selectedStatus = signal('');

  readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.totalRecords() / this.pageSize)),
  );

  readonly firstRecord = computed(() =>
    this.bookings().length === 0
      ? 0
      : (this.currentPage() - 1) * this.pageSize + 1,
  );

  readonly lastRecord = computed(() =>
    this.bookings().length === 0
      ? 0
      : this.firstRecord() + this.bookings().length - 1,
  );

  readonly canPrevious = computed(() =>
    !this.isLoading() &&
    !this.errorMessage() &&
    this.currentPage() > 1,
  );

  readonly canNext = computed(() =>
    !this.isLoading() &&
    !this.errorMessage() &&
    this.currentPage() < this.pageCount(),
  );
  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly lastUpdated = signal<Date | null>(null);

  readonly selectedBooking = signal<Booking | null>(null);
  readonly confirmingBooking = signal<Booking | null>(null);
  readonly rejectingBooking = signal<Booking | null>(null);
  readonly reschedulingBooking = signal<Booking | null>(null);
  readonly assigningBooking = signal<Booking | null>(null);

  readonly walkInOpen = signal(false);

  /** Check-in / no-show / cancel waiting for the manager's confirmation. */
  readonly statusAction = signal<{ readonly booking: Booking; readonly action: BookingStatusAction } | null>(null);
  readonly statusBusy = signal(false);

  readonly actionModalOpen = computed(() =>
    this.confirmingBooking() !== null ||
    this.rejectingBooking() !== null ||
    this.reschedulingBooking() !== null ||
    this.assigningBooking() !== null ||
    this.statusAction() !== null ||
    this.walkInOpen(),
  );

  readonly rowKey = (row: Booking): string => row.id;

  readonly actions: readonly DataTableAction<Booking>[] = [
    {
      id: 'view',
      label: 'View',
      disabled: () => this.actionModalOpen(),
    },
    {
      id: 'confirm',
      label: 'Confirm',
      disabled: row =>
        row.status !== 'Requested' ||
        this.isLoading() ||
        this.actionModalOpen(),
    },
    {
      id: 'reject',
      label: 'Reject',
      disabled: row =>
        row.status !== 'Requested' ||
        this.isLoading() ||
        this.actionModalOpen(),
    },
    {
      id: 'reschedule',
      label: 'Reschedule',
      disabled: row =>
        !this.canReschedule(row) ||
        this.isLoading() ||
        this.actionModalOpen(),
    },
    {
      id: 'check-in',
      label: 'Check In (open job card)',
      disabled: row =>
        !this.canChangeStatus(row, 'check-in') ||
        this.isLoading() ||
        this.actionModalOpen(),
    },
    {
      id: 'no-show',
      label: 'Mark No-show',
      disabled: row =>
        !this.canChangeStatus(row, 'no-show') ||
        this.isLoading() ||
        this.actionModalOpen(),
    },
    {
      id: 'cancel',
      label: 'Cancel Booking',
      disabled: row =>
        !this.canChangeStatus(row, 'cancel') ||
        this.isLoading() ||
        this.actionModalOpen(),
    },
    {
      id: 'assign',
      label: 'Assign Mechanic & Bay',
      disabled: row =>
        !this.canAssign(row) ||
        this.isLoading() ||
        !!this.errorMessage() ||
        this.actionModalOpen(),
    },
  ];

  readonly statusOptions: readonly DataTableFilterOption[] =
    BOOKING_STATUSES.map(status => ({
      label: this.statusLabel(status),
      value: status,
    }));

  readonly statusCell =
    viewChild<TemplateRef<DataTableCellContext<Booking>>>(
      'statusCell',
    );

  readonly appointmentCell =
    viewChild<TemplateRef<DataTableCellContext<Booking>>>(
      'appointmentCell',
    );

  readonly columns = computed(() =>
    COLUMNS.map(column => {
      if (column.key === 'status') {
        return {
          ...column,
          template: this.statusCell(),
        };
      }

      if (column.key === 'slotStart') {
        return {
          ...column,
          template: this.appointmentCell(),
        };
      }

      return column;
    }),
  );



  ngOnInit(): void {
    if (!this.route) {
      this.loadBookings();
      return;
    }
    let first = true;
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const open = params.get('open');
        if (first) {
          first = false;
          this.pendingOpenId = open;
          this.loadBookings();
          return;
        }
        // Already on Bookings and a notification link was clicked: reload page 1 and open it.
        if (open) {
          this.pendingOpenId = open;
          this.loadBookings(1);
        }
      });
  }

  /** Opens the booking a notification pointed at, if it is in the loaded page. */
  private openPendingBooking(rows: readonly Booking[]): void {
    const id = this.pendingOpenId;
    if (!id) {
      return;
    }
    this.pendingOpenId = null;
    const row = rows.find(b => b.id === id);
    if (row) {
      this.selectedBooking.set(row);
    } else {
      this.toast.info(
        'Booking not on this page',
        'Clear the date or status filter, or check the next page.',
      );
    }
  }

  loadBookings(page = this.currentPage()): void {
    if (
      this.isLoading() ||
      this.actionModalOpen() ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 2147483647
    ) {
      return;
    }

    this.currentPage.set(page);
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.bookings.set([]);
    this.totalRecords.set(0);
    this.selectedBooking.set(null);
    this.lastUpdated.set(null);

    defer(() => this.bookingApi.getBookings({
      page,
      pageSize: this.pageSize,
      date: this.selectedDate() || undefined,
      status: BOOKING_STATUSES.find(
        status => status === this.selectedStatus(),
      ),
    }))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false)),
      )
      .subscribe({
        next: response => {
          this.bookings.set(response.items);
          this.currentPage.set(response.page);
          this.totalRecords.set(response.total);
          this.lastUpdated.set(new Date());
          this.openPendingBooking(response.items);
        },
        error: (error: unknown) => {
          this.bookings.set([]);
          this.totalRecords.set(0);
          this.errorMessage.set(this.resolveError(error));
        },
      });
  }

  refresh(): void {
    this.loadBookings();
  }

  previousPage(): void {
    if (this.canPrevious()) {
      this.loadBookings(this.currentPage() - 1);
    }
  }

  nextPage(): void {
    if (this.canNext()) {
      this.loadBookings(this.currentPage() + 1);
    }
  }

  firstPage(): void {
    if (!this.isLoading() && this.currentPage() !== 1) {
      this.loadBookings(1);
    }
  }

  changeDate(value: string): void {
    if (
      this.isLoading() ||
      this.actionModalOpen() ||
      value === this.selectedDate()
    ) {
      return;
    }

    if (value !== '') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return;
      }

      const date = new Date(`${value}T00:00:00Z`);

      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value ||
        value.startsWith('0000-')
      ) {
        return;
      }
    }

    this.selectedDate.set(value);
    this.loadBookings(1);
  }

  changeStatus(value: string): void {
    if (
      this.isLoading() ||
      this.actionModalOpen() ||
      value === this.selectedStatus() ||
      (
        value !== '' &&
        !this.statusOptions.some(option => option.value === value)
      )
    ) {
      return;
    }

    this.selectedStatus.set(value);
    this.loadBookings(1);
  }

  clearFilters(): void {
    if (this.isLoading() || this.actionModalOpen()) {
      return;
    }

    this.selectedDate.set('');
    this.selectedStatus.set('');
    this.loadBookings(1);
  }

  handleAction(event: DataTableActionEvent<Booking>): void {
    if (
      this.isLoading() ||
      this.errorMessage() ||
      this.actionModalOpen()
    ) {
      return;
    }

    if (event.actionId === 'view') {
      this.selectedBooking.set(event.row);
      return;
    }

    if (
      event.actionId === 'check-in' ||
      event.actionId === 'no-show' ||
      event.actionId === 'cancel'
    ) {
      const row = this.bookings().find(booking => booking.id === event.row.id);
      if (!row || !this.canChangeStatus(row, event.actionId)) {
        return;
      }
      this.selectedBooking.set(null);
      this.statusAction.set({ booking: row, action: event.actionId });
      return;
    }

    if (
      event.actionId !== 'confirm' &&
      event.actionId !== 'reject' &&
      event.actionId !== 'reschedule' &&
      event.actionId !== 'assign'
    ) {
      return;
    }

    const current = this.bookings().find(
      booking => booking.id === event.row.id,
    );

    if (!current) {
      return;
    }

    if (event.actionId === 'assign') {
      if (!this.canAssign(current)) {
        return;
      }

      this.selectedBooking.set(null);
      this.assigningBooking.set(current);
      return;
    }

    if (event.actionId === 'reschedule') {
      if (!this.canReschedule(current)) {
        return;
      }

      this.selectedBooking.set(null);
      this.reschedulingBooking.set(current);
      return;
    }

    if (current.status !== 'Requested') {
      return;
    }

    this.selectedBooking.set(null);

    if (event.actionId === 'reject') {
      this.rejectingBooking.set(current);
      return;
    }

    this.confirmingBooking.set(current);
  }

  closeConfirmation(): void {
    this.confirmingBooking.set(null);
  }

  // ---------------------------------------------------------- check-in / no-show / cancel

  /** Check-in and no-show need a confirmed booking; cancel works before arrival. */
  canChangeStatus(booking: Booking, action: BookingStatusAction): boolean {
    if (action === 'cancel') {
      return booking.status === 'Requested' || booking.status === 'Confirmed';
    }
    return booking.status === 'Confirmed';
  }

  statusTitle(action: BookingStatusAction): string {
    return action === 'check-in'
      ? 'Check in this vehicle'
      : action === 'no-show'
        ? 'Mark as no-show'
        : 'Cancel this booking';
  }

  statusMessage(booking: Booking, action: BookingStatusAction): string {
    const who = `${booking.customerName} · ${booking.vehicleLabel} · ${booking.serviceName}`;
    return action === 'check-in'
      ? `${who}. The vehicle has arrived: this opens a job card and adds it to the queue.`
      : action === 'no-show'
        ? `${who}. The customer did not come. The slot is freed and the customer is told.`
        : `${who}. The booking is cancelled and the customer is told.`;
  }

  statusConfirmText(action: BookingStatusAction): string {
    return action === 'check-in' ? 'Check in' : action === 'no-show' ? 'Mark no-show' : 'Cancel booking';
  }

  statusActionTone(action: BookingStatusAction): ConfirmationTone {
    return action === 'check-in' ? 'primary' : action === 'no-show' ? 'warning' : 'danger';
  }

  closeStatusAction(): void {
    if (!this.statusBusy()) {
      this.statusAction.set(null);
    }
  }

  confirmStatusAction(): void {
    const pending = this.statusAction();
    if (!pending || this.statusBusy()) {
      return;
    }
    this.statusBusy.set(true);
    this.actionApi
      .changeBookingStatus(pending.booking.id, pending.action)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.statusBusy.set(false)),
      )
      .subscribe({
        next: booking => {
          this.statusAction.set(null);
          if (pending.action === 'check-in') {
            this.toast.success('Vehicle checked in', 'Job card opened. Taking you there.');
            if (booking.jobCardId) {
              void this.router.navigate(['/job-cards', booking.jobCardId]);
              return;
            }
          } else {
            this.toast.success(
              pending.action === 'no-show' ? 'Marked as no-show' : 'Booking cancelled',
              'The customer has been told.',
            );
          }
          this.loadBookings();
        },
        error: (error: unknown) => {
          this.statusAction.set(null);
          this.toast.error('Booking not updated', this.statusError(error));
          this.loadBookings();
        },
      });
  }

  private statusError(error: unknown): string {
    if (error instanceof ApiError && (error.status === 400 || error.status === 409) && error.message) {
      return error.message;
    }
    if (error instanceof ApiError && error.status === 0) {
      return 'Unable to connect to the server. Check your connection.';
    }
    return 'Refresh the list and try again.';
  }

  onBookingConfirmed(booking: Booking): void {
    const pending = this.confirmingBooking();

    if (!pending) {
      return;
    }

    if (
      booking.id.toLowerCase() !== pending.id.toLowerCase() ||
      booking.status !== 'Confirmed'
    ) {
      this.onConfirmationRefreshRequired();
      return;
    }

    this.confirmingBooking.set(null);

    this.toast.success(
      'Booking confirmed',
      'Confirmation received. Refreshing the booking list.',
    );

    this.loadBookings();
  }

  onConfirmationRefreshRequired(): void {
    if (!this.confirmingBooking()) {
      return;
    }

    this.confirmingBooking.set(null);

    this.toast.warning(
      'Confirmation requires review',
      'Review the latest booking status before attempting confirmation again.',
    );

    this.loadBookings();
  }

  closeRejection(): void {
    this.rejectingBooking.set(null);
  }

  onBookingRejected(booking: Booking): void {
    const pending = this.rejectingBooking();

    if (!pending) {
      return;
    }

    if (
      booking.id.toLowerCase() !== pending.id.toLowerCase() ||
      booking.status !== 'Declined' ||
      !booking.declineReason?.trim()
    ) {
      this.onRejectionRefreshRequired();
      return;
    }

    this.rejectingBooking.set(null);

    this.toast.success(
      'Booking rejected',
      'Rejection received. Refreshing the booking list.',
    );

    this.loadBookings();
  }

  onRejectionRefreshRequired(): void {
    if (!this.rejectingBooking()) {
      return;
    }

    this.rejectingBooking.set(null);

    this.toast.warning(
      'Rejection requires review',
      'Review the latest booking status before attempting rejection again.',
    );

    this.loadBookings();
  }

  private canReschedule(booking: Booking): boolean {
    return booking.status === 'Requested' ||
      booking.status === 'Confirmed';
  }

  closeReschedule(): void {
    this.reschedulingBooking.set(null);
  }

  onBookingRescheduled(booking: Booking): void {
    const pending = this.reschedulingBooking();

    if (!pending) {
      return;
    }

    const oldStart = Date.parse(pending.slotStart);
    const oldEnd = Date.parse(pending.slotEnd);
    const newStart = Date.parse(booking.slotStart);
    const newEnd = Date.parse(booking.slotEnd);

    if (
      booking.id.toLowerCase() !== pending.id.toLowerCase() ||
      booking.status !== pending.status ||
      !this.canReschedule(booking) ||
      !Number.isFinite(oldStart) ||
      !Number.isFinite(oldEnd) ||
      !Number.isFinite(newStart) ||
      !Number.isFinite(newEnd) ||
      newStart === oldStart ||
      newEnd <= newStart ||
      newEnd - newStart !== oldEnd - oldStart ||
      booking.mechanicId !== pending.mechanicId ||
      booking.bayId !== pending.bayId
    ) {
      this.onRescheduleRefreshRequired();
      return;
    }

    this.reschedulingBooking.set(null);

    this.toast.success(
      'Booking rescheduled',
      'Reschedule received. Refreshing the booking list.',
    );

    this.loadBookings();
  }

  onRescheduleRefreshRequired(): void {
    if (!this.reschedulingBooking()) {
      return;
    }

    this.reschedulingBooking.set(null);

    this.toast.warning(
      'Reschedule requires review',
      'Review the latest appointment before attempting reschedule again.',
    );

    this.loadBookings();
  }

  private canAssign(booking: Booking): boolean {
    const jobId = booking.jobCardId;

    return booking.status === 'CheckedIn' &&
      typeof jobId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId) &&
      jobId !== '00000000-0000-0000-0000-000000000000';
  }

  closeAssignment(): void {
    this.assigningBooking.set(null);
  }

  onJobAssigned(job: JobSummaryDto): void {
    const pending = this.assigningBooking();

    if (!pending) {
      return;
    }

    if (
      !this.canAssign(pending) ||
      job.id.toLowerCase() !== pending.jobCardId?.toLowerCase() ||
      job.status !== 'Open' ||
      !job.mechanicId ||
      !job.bayId ||
      job.mechanicId === '00000000-0000-0000-0000-000000000000' ||
      job.bayId === '00000000-0000-0000-0000-000000000000'
    ) {
      this.onAssignmentRefreshRequired();
      return;
    }

    this.assigningBooking.set(null);

    this.toast.success(
      'Job assignment updated',
      'Job Card assignment updated. Booking assignment details may differ.',
    );

    this.loadBookings();
  }

  onAssignmentRefreshRequired(): void {
    if (!this.assigningBooking()) {
      return;
    }

    this.assigningBooking.set(null);

    this.toast.warning(
      'Assignment requires review',
      'Review the latest Job Card assignment before attempting another update.',
    );

    this.loadBookings();
  }

  openWalkIn(): void {
    if (
      this.isLoading() ||
      this.errorMessage() ||
      this.actionModalOpen() ||
      this.selectedBooking()
    ) {
      return;
    }

    this.walkInOpen.set(true);
  }

  closeWalkIn(): void {
    this.walkInOpen.set(false);
  }

  onWalkInCreated(job: JobSummaryDto): void {
    if (!this.walkInOpen()) {
      return;
    }

    this.walkInOpen.set(false);

    this.toast.success(
      'Walk-in created',
      `Job Card ${job.number} created successfully.`,
    );

    this.loadBookings();
  }

  onWalkInRefreshRequired(): void {
    if (!this.walkInOpen()) {
      return;
    }

    this.walkInOpen.set(false);

    this.toast.warning(
      'Walk-in requires review',
      'Review bookings and job cards before creating another walk-in.',
    );

    this.loadBookings();
  }

  readonly copied = signal(false);

  /** Copies the full booking identifier; a blocked clipboard fails silently. */
  async copyId(id: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(id);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      this.copied.set(false);
    }
  }

  closeDetails(): void {
    this.selectedBooking.set(null);
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'CheckedIn':
        return 'Checked In';
      case 'NoShow':
        return 'No Show';
      default:
        return status;
    }
  }

  statusTone(status: string): StatusBadgeTone {
    if (Object.prototype.hasOwnProperty.call(
      STATUS_TONES,
      status,
    )) {
      return STATUS_TONES[status as BookingStatus];
    }

    return 'neutral';
  }

  private resolveError(error: unknown): string {
    if (error instanceof BookingResponseError) {
      return 'The server returned invalid booking information. Please try again.';
    }

    if (error instanceof ApiError) {
      switch (error.status) {
        case 0:
          return 'Unable to connect to the server. Check your connection.';
        case 401:
          return 'Your session is no longer valid. Please sign in again.';
        case 403:
          return 'You do not have permission to access bookings.';
        case 429:
          return 'Too many requests. Please try again later.';
        default:
          return 'Unable to load bookings. Please try again.';
      }
    }

    return 'Unable to load bookings. Please try again.';
  }
}

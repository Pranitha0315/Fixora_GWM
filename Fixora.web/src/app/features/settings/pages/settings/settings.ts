import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { OnInit } from '@angular/core';

import { SessionService } from '../../../../core/auth/session.service';
import { ApiError } from '../../../../core/models/api-error.model';
import { Button } from '../../../../shared/components/button/button';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { LoadingState } from '../../../../shared/components/loading-state/loading-state';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { ToastService } from '../../../../shared/services/toast.service';
import { settingsProblems } from '../../models/settings.model';
import type { ServiceUpsert, WorkshopService, WorkshopSettings } from '../../models/settings.model';
import { SettingsApiService } from '../../services/settings-api.service';

type TextKey = 'name' | 'phone' | 'emergencyPhone' | 'address' | 'openTime' | 'closeTime';
type NumKey = 'slotMinutes' | 'cancelCutoffHours' | 'etaShiftNotifyMinutes' | 'loyaltyPercent' | 'loyaltyCapRupees' | 'vatPercent';

const NEW_SERVICE: ServiceUpsert = { name: '', category: 'Maintenance', standardMinutes: 60, basePrice: 0, active: true };

/**
 * Workshop settings: details, opening hours, booking rules and loyalty rules
 * (owner saves), plus the services catalog customers book from (staff edit).
 */
@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [Button, DecimalPipe, ErrorState, LoadingState, NgTemplateOutlet, StatusBadge],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings implements OnInit {
  private readonly api = inject(SettingsApiService);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly form = signal<WorkshopSettings | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  readonly services = signal<readonly WorkshopService[]>([]);
  /** Service being edited: its id, or 'new'. */
  readonly editingId = signal<string | null>(null);
  readonly serviceDraft = signal<ServiceUpsert>(NEW_SERVICE);
  readonly serviceSaving = signal(false);
  readonly serviceError = signal<string | null>(null);

  /** Only the owner may change workshop settings (the server enforces this too). */
  readonly isOwner = computed(() => {
    this.session.session();
    return this.session.hasAnyRole(['Owner', 'PlatformAdmin']);
  });
  readonly problems = computed(() => {
    const f = this.form();
    return f ? settingsProblems(f) : [];
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.api
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.form.set(s);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
    this.loadServices();
  }

  loadServices(): void {
    this.api
      .services()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (list) => this.services.set(list), error: () => this.services.set([]) });
  }

  // ---------------------------------------------------------------- workshop settings

  onText(key: TextKey, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.form.update((f) => (f ? { ...f, [key]: value } : f));
  }

  onNumber(key: NumKey, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.form.update((f) => (f ? { ...f, [key]: value } : f));
  }

  onLoyalty(event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    this.form.update((f) => (f ? { ...f, loyaltyEnabled: value } : f));
  }

  save(): void {
    const f = this.form();
    if (!f || this.saving() || !this.isOwner() || this.problems().length > 0) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.api
      .save(f)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.form.set(saved);
          this.saving.set(false);
          this.toast.success('Settings saved', 'Customers see the new rules straight away.');
        },
        error: (e: unknown) => {
          this.saving.set(false);
          this.saveError.set(
            e instanceof ApiError && e.status === 403
              ? 'Only the owner can change workshop settings.'
              : e instanceof ApiError && e.status === 400 && e.message
                ? e.message
                : 'Settings were not saved. Try again.',
          );
        },
      });
  }

  // ---------------------------------------------------------------- services catalog

  editService(s: WorkshopService | null): void {
    this.serviceError.set(null);
    if (s === null) {
      this.editingId.set('new');
      this.serviceDraft.set(NEW_SERVICE);
      return;
    }
    this.editingId.set(s.id);
    this.serviceDraft.set({ name: s.name, category: s.category, standardMinutes: s.standardMinutes, basePrice: s.basePrice, active: s.active });
  }

  cancelService(): void {
    this.editingId.set(null);
    this.serviceError.set(null);
  }

  onServiceText(key: 'name' | 'category', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.serviceDraft.update((d) => ({ ...d, [key]: value }));
  }

  onServiceNumber(key: 'standardMinutes' | 'basePrice', event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) this.serviceDraft.update((d) => ({ ...d, [key]: value }));
  }

  onServiceActive(event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    this.serviceDraft.update((d) => ({ ...d, active: value }));
  }

  saveService(): void {
    const id = this.editingId();
    const d = this.serviceDraft();
    if (id === null || this.serviceSaving()) return;
    if (!d.name.trim() || d.standardMinutes <= 0 || d.basePrice < 0) {
      this.serviceError.set('Enter a name, a duration above 0 and a price of 0 or more.');
      return;
    }
    this.serviceSaving.set(true);
    this.serviceError.set(null);
    this.api
      .saveService(id === 'new' ? null : id, { ...d, name: d.name.trim(), category: d.category.trim() || 'General' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.serviceSaving.set(false);
          this.editingId.set(null);
          this.toast.success(id === 'new' ? 'Service added' : 'Service updated', saved.name);
          this.loadServices();
        },
        error: (e: unknown) => {
          this.serviceSaving.set(false);
          this.serviceError.set(e instanceof ApiError && e.status === 400 && e.message ? e.message : 'The service was not saved. Try again.');
        },
      });
  }
}

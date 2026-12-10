export const SETTINGS_API = 'api/v1/manager/settings';

/** WorkshopSettingsDto (GET/PUT settings; PUT is owner-only). Times are "HH:mm". */
export interface WorkshopSettings {
  readonly name: string;
  readonly phone: string;
  readonly emergencyPhone: string;
  readonly address: string;
  readonly openTime: string;
  readonly closeTime: string;
  readonly slotMinutes: number;
  readonly cancelCutoffHours: number;
  readonly etaShiftNotifyMinutes: number;
  readonly loyaltyEnabled: boolean;
  readonly loyaltyPercent: number;
  readonly loyaltyCapRupees: number;
  /** VAT percent on (subtotal − loyalty), e.g. 15 for 15%. Applied when the invoice is issued. */
  readonly vatPercent: number;
}

export interface WorkshopService {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly standardMinutes: number;
  readonly basePrice: number;
  readonly active: boolean;
}

export type ServiceUpsert = Omit<WorkshopService, 'id'>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function toSettings(raw: unknown): WorkshopSettings {
  if (raw === null || typeof raw !== 'object') throw new Error('Invalid settings');
  const r = raw as Record<string, unknown>;
  if (typeof r['openTime'] !== 'string' || typeof r['closeTime'] !== 'string') throw new Error('Invalid settings');
  return {
    name: str(r['name']),
    phone: str(r['phone']),
    emergencyPhone: str(r['emergencyPhone']),
    address: str(r['address']),
    openTime: str(r['openTime']),
    closeTime: str(r['closeTime']),
    slotMinutes: num(r['slotMinutes']),
    cancelCutoffHours: num(r['cancelCutoffHours']),
    etaShiftNotifyMinutes: num(r['etaShiftNotifyMinutes']),
    loyaltyEnabled: r['loyaltyEnabled'] === true,
    loyaltyPercent: num(r['loyaltyPercent']),
    loyaltyCapRupees: num(r['loyaltyCapRupees']),
    vatPercent: num(r['vatPercent']),
  };
}

export function toService(raw: unknown): WorkshopService | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r['id'] !== 'string' || typeof r['name'] !== 'string') return null;
  return {
    id: r['id'],
    name: r['name'],
    category: str(r['category']),
    standardMinutes: num(r['standardMinutes']),
    basePrice: num(r['basePrice']),
    active: r['active'] !== false,
  };
}

export function toServiceList(raw: unknown): readonly WorkshopService[] {
  if (!Array.isArray(raw)) throw new Error('Invalid service list');
  return raw.map(toService).filter((s): s is WorkshopService => s !== null);
}

/** Problems with the form, in plain words; empty when it can be saved. */
export function settingsProblems(s: WorkshopSettings): string[] {
  const out: string[] = [];
  if (!s.name.trim()) out.push('Enter the workshop name.');
  if (!/^\d{2}:\d{2}$/.test(s.openTime) || !/^\d{2}:\d{2}$/.test(s.closeTime) || s.closeTime <= s.openTime)
    out.push('Closing time must be after opening time.');
  if (s.loyaltyPercent < 0 || s.loyaltyPercent > 20) out.push('Loyalty discount must be between 0 and 20%.');
  if (s.loyaltyCapRupees < 0) out.push('The loyalty limit cannot be negative.');
  if (s.vatPercent < 0 || s.vatPercent > 30) out.push('VAT must be between 0 and 30%.');
  return out;
}

export interface Part {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  readonly quantity: number;
  readonly reorderLevel: number;
  readonly unitCost: number;
  readonly sellPrice: number;
  readonly low: boolean;
  readonly daysLeft: number;
}

export interface PartUpsert {
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  readonly quantity: number;
  readonly reorderLevel: number;
  readonly unitCost: number;
  readonly sellPrice: number;
}

export interface StockAdjust {
  readonly delta: number;
  readonly reason: string;
}

export interface PartsOrderCreate {
  readonly partId: string;
  readonly qty: number;
  readonly dealer: string;
  readonly unitCost: number;
  readonly insightId: string | null;
}

export interface PartsOrder {
  readonly id: string;
  readonly partId: string;
  readonly partName: string;
  readonly qty: number;
  readonly dealer: string;
  readonly unitCost: number;
  readonly status: string;
  readonly createdAt: string;
  readonly deliveredAt: string | null;
}

export const PARTS_ORDER_STATUSES = [
  'Placed',
  'Delivered',
  'Cancelled',
] as const;

export type PartsOrderStatus =
  (typeof PARTS_ORDER_STATUSES)[number];

export const PART_NAME_MAX_LENGTH = 200;
export const PART_SKU_MAX_LENGTH = 50;
export const PART_CATEGORY_MAX_LENGTH = 100;
export const STOCK_ADJUST_REASON_MAX_LENGTH = 500;
export const DEALER_NAME_MAX_LENGTH = 200;

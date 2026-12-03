import type { Part, PartsOrder } from '../models/part.model';

export class PartResponseError extends Error {
  constructor(field: string) {
    super(`Invalid part response: ${field}`);
    this.name = 'PartResponseError';
  }
}

export function validatePartResponse(data: unknown): Part {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new PartResponseError('root');
  }

  const record = data as Record<string, unknown>;

  if (typeof record['id'] !== 'string' || !record['id']) {
    throw new PartResponseError('id');
  }

  if (typeof record['name'] !== 'string' || !record['name']) {
    throw new PartResponseError('name');
  }

  if (typeof record['quantity'] !== 'number' || !Number.isSafeInteger(record['quantity']) || record['quantity'] < 0) {
    throw new PartResponseError('quantity');
  }

  if (typeof record['reorderLevel'] !== 'number' || !Number.isSafeInteger(record['reorderLevel']) || record['reorderLevel'] < 0) {
    throw new PartResponseError('reorderLevel');
  }

  if (typeof record['unitCost'] !== 'number' || !Number.isFinite(record['unitCost']) || record['unitCost'] < 0) {
    throw new PartResponseError('unitCost');
  }

  if (typeof record['sellPrice'] !== 'number' || !Number.isFinite(record['sellPrice']) || record['sellPrice'] < 0) {
    throw new PartResponseError('sellPrice');
  }

  if (typeof record['low'] !== 'boolean') {
    throw new PartResponseError('low');
  }

  if (typeof record['daysLeft'] !== 'number' || !Number.isFinite(record['daysLeft']) || record['daysLeft'] < 0) throw new PartResponseError('daysLeft');

  return {
    id: record['id'] as string,
    sku: typeof record['sku'] === 'string' ? record['sku'] as string : '',
    name: record['name'] as string,
    category: typeof record['category'] === 'string' ? record['category'] as string : '',
    quantity: record['quantity'] as number,
    reorderLevel: record['reorderLevel'] as number,
    unitCost: record['unitCost'] as number,
    sellPrice: record['sellPrice'] as number,
    low: record['low'] as boolean,
    daysLeft: record['daysLeft'] as number,
  };
}

export function validatePartListResponse(data: unknown): readonly Part[] {
  if (!Array.isArray(data)) {
    throw new PartResponseError('root (expected array)');
  }

  const rows = data.map(validatePartResponse);
  if (new Set(rows.map(row => row.id.toLowerCase())).size !== rows.length) throw new PartResponseError('duplicate part id');
  return rows;
}

export function validatePartsOrderResponse(data: unknown): PartsOrder {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new PartResponseError('order root');
  }

  const record = data as Record<string, unknown>;

  if (typeof record['id'] !== 'string' || !record['id']) {
    throw new PartResponseError('order.id');
  }

  if (typeof record['partId'] !== 'string') {
    throw new PartResponseError('order.partId');
  }

  if (typeof record['qty'] !== 'number' || !Number.isSafeInteger(record['qty']) || record['qty'] <= 0) {
    throw new PartResponseError('order.qty');
  }

  if (typeof record['status'] !== 'string' || !['Placed', 'Delivered', 'Cancelled'].includes(record['status'])) {
    throw new PartResponseError('order.status');
  }

  if (typeof record['unitCost'] !== 'number' || !Number.isFinite(record['unitCost']) || record['unitCost'] < 0) throw new PartResponseError('order.unitCost');

  return {
    id: record['id'] as string,
    partId: record['partId'] as string,
    partName: typeof record['partName'] === 'string' ? record['partName'] as string : '',
    qty: record['qty'] as number,
    dealer: typeof record['dealer'] === 'string' ? record['dealer'] as string : '',
    unitCost: record['unitCost'] as number,
    status: record['status'] as string,
    createdAt: typeof record['createdAt'] === 'string' ? record['createdAt'] as string : '',
    deliveredAt: typeof record['deliveredAt'] === 'string' ? record['deliveredAt'] as string : null,
  };
}

export function validatePartsOrderListResponse(data: unknown): readonly PartsOrder[] {
  if (!Array.isArray(data)) {
    throw new PartResponseError('orders root (expected array)');
  }

  const rows = data.map(validatePartsOrderResponse);
  if (new Set(rows.map(row => row.id.toLowerCase())).size !== rows.length) throw new PartResponseError('duplicate order id');
  return rows;
}

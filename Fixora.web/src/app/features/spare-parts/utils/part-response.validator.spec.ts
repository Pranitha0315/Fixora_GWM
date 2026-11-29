import { validatePartResponse, validatePartListResponse, validatePartsOrderResponse, validatePartsOrderListResponse } from './part-response.validator';

const part = { id: 'p1', sku: 'SKU1', name: 'Filter', category: 'Parts', quantity: 10, reorderLevel: 3, unitCost: 100, sellPrice: 150, low: false, daysLeft: 99 };
const order = { id: 'o1', partId: 'p1', partName: 'Filter', qty: 2, dealer: 'Dealer', unitCost: 100, status: 'Placed', createdAt: '2026-11-29T00:00:00Z', deliveredAt: null };

describe('Day09 strict response validation', () => {
  it('preserves valid part data', () => expect(validatePartResponse(part)).toEqual(part));
  it('rejects negative quantity', () => expect(() => validatePartResponse({...part, quantity: -1})).toThrow());
  it('rejects fractional quantity', () => expect(() => validatePartResponse({...part, quantity: 1.5})).toThrow());
  it('rejects missing daysLeft', () => expect(() => validatePartResponse({...part, daysLeft: undefined})).toThrow());
  it('rejects negative cost', () => expect(() => validatePartResponse({...part, unitCost: -1})).toThrow());
  it('rejects nonfinite price', () => expect(() => validatePartResponse({...part, sellPrice: Infinity})).toThrow());
  it('rejects duplicate parts', () => expect(() => validatePartListResponse([part, part])).toThrow());
  it('preserves valid order', () => expect(validatePartsOrderResponse(order)).toEqual(order));
  it('rejects missing order cost', () => expect(() => validatePartsOrderResponse({...order, unitCost: undefined})).toThrow());
  it('rejects zero order quantity', () => expect(() => validatePartsOrderResponse({...order, qty: 0})).toThrow());
  it('rejects fractional order quantity', () => expect(() => validatePartsOrderResponse({...order, qty: 1.5})).toThrow());
  it('rejects unknown order status', () => expect(() => validatePartsOrderResponse({...order, status: 'Unknown'})).toThrow());
  it('rejects duplicate orders', () => expect(() => validatePartsOrderListResponse([order, order])).toThrow());
  it('accepts empty part list', () => expect(validatePartListResponse([])).toEqual([]));
  it('accepts empty order list', () => expect(validatePartsOrderListResponse([])).toEqual([]));
});

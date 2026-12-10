import { paymentMethodText } from './invoice.model';

describe('paymentMethodText', () => {
  it('PMT-01 shows the saved-card reference for in-app card payments', () => {
    expect(
      paymentMethodText({ paymentMethod: 'Card', paymentReference: 'Visa •••• 4242 (test mode)' }),
    ).toBe('Card in app · Visa •••• 4242 (test mode)');
  });

  it('PMT-02 labels counter payments', () => {
    expect(paymentMethodText({ paymentMethod: 'BankTransfer' })).toBe('Bank transfer');
    expect(paymentMethodText({ paymentMethod: 'Cash', paymentReference: null })).toBe('Cash');
  });

  it('PMT-03 handles a missing method', () => {
    expect(paymentMethodText({ paymentMethod: null })).toBe('Method not recorded');
  });
});

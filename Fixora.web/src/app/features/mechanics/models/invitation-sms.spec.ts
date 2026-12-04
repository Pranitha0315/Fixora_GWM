import { internationalPhone, invitationMessage, whatsappLink } from './invitation.model';

describe('invitation SMS / WhatsApp helpers', () => {
  it('IS-01 turns Sri Lankan mobiles into international form', () => {
    expect(internationalPhone('0771234567')).toBe('94771234567');
    expect(internationalPhone('+94 77 123 4567')).toBe('94771234567');
    expect(internationalPhone('771234567')).toBe('94771234567');
    expect(internationalPhone('0112345678')).toBeNull();
  });

  it('IS-02 writes the invite message with the code and an optional link', () => {
    expect(invitationMessage({ name: 'Nimal', token: 'ABC123DEF0' }, null)).toContain('enter ABC123DEF0');
    expect(invitationMessage({ name: 'Nimal', token: 'ABC123DEF0' }, 'https://m.example/x')).toContain('Or open https://m.example/x');
  });

  it('IS-03 builds a wa.me link only for a usable number', () => {
    expect(whatsappLink({ name: 'N', token: 'T0K3N12345', phone: '0771234567' }, null)).toMatch(/^https:\/\/wa\.me\/94771234567\?text=/);
    expect(whatsappLink({ name: 'N', token: 'T0K3N12345', phone: '12' }, null)).toBeNull();
  });
});

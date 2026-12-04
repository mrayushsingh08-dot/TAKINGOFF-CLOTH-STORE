'use strict';

/** Normalises an Indian-style mobile number to digits with country code (for wa.me links). */
function toWhatsAppNumber(input, countryCode = '91') {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `${countryCode}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `${countryCode}${digits.slice(1)}`;
  return digits;
}

module.exports = { toWhatsAppNumber };

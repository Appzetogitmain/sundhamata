/**
 * Formats an Indian mobile number for wa.me links (digits only with 91 country code).
 * Returns null if no valid digits are present.
 */
export const formatWhatsAppPhone = (mobile) => {
  const digits = String(mobile ?? '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 10 ? digits : null;
};

/**
 * Builds a clean WhatsApp message asking a registered vendor to supply spare parts
 * (intentionally omits any prices since vendor quotes on arrival).
 */
export const buildSparePartsWhatsAppMessage = ({
  vendorName,
  refCode,
  deviceLabel,
  parts = [],
  note = null,
}) => {
  const lines = [
    `Hello ${vendorName || 'Sir'},`,
    '',
    `Please arrange the following spare parts for *${refCode}* (${deviceLabel}):`,
    '',
    ...parts.map((p, i) => `${i + 1}. ${p.name} — Qty: ${p.qty || 1}`),
  ];
  if (note && String(note).trim()) {
    lines.push('', `Note: ${String(note).trim()}`);
  }
  lines.push('', 'Please confirm availability and bring them to the store. Thank you!');
  return lines.join('\n');
};

export const buildWhatsAppUrl = (mobile, message) => {
  const phone = formatWhatsAppPhone(mobile);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
};

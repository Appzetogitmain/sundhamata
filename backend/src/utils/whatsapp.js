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

/**
 * Builds ONE consolidated WhatsApp message covering multiple repair jobs / refurbished units
 * (intentionally omits any prices since vendor quotes on arrival).
 */
export const buildConsolidatedSparePartsMessage = ({
  vendorName,
  batchCode = null,
  groups = [],
  note = null,
}) => {
  const jobLabel = groups.length === 1 ? '1 Job' : `${groups.length} Jobs`;
  const heading = batchCode
    ? `Please arrange the following spare parts (*Batch ${batchCode}* · ${jobLabel}):`
    : `Please arrange the following spare parts (${jobLabel}):`;
  const lines = [`Hello ${vendorName || 'Sir'},`, '', heading];

  groups.forEach((group, idx) => {
    lines.push('', `*${idx + 1}. ${group.refCode} — ${group.deviceLabel}*`);
    if (group.customerName && String(group.customerName).trim()) {
      lines.push(`Customer: ${String(group.customerName).trim()}`);
    }
    for (const part of group.parts ?? []) {
      lines.push(`• ${part.name} — Qty: ${part.qty || 1}`);
    }
  });

  if (note && String(note).trim()) {
    lines.push('', `Note: ${String(note).trim()}`);
  }
  lines.push('', 'Please confirm availability and bring them to the store. Thank you!');
  return lines.join('\n');
};

/**
 * Builds a WhatsApp message for a spare-part rejection, return, or exchange.
 * Strictly omits any prices, costs, or payable differences.
 */
export const buildPartIssueWhatsAppMessage = ({
  vendorName,
  issueCode,
  batchCode,
  type,
  refCode,
  deviceLabel,
  partName,
  qty = 1,
  reasonLabel,
  note = null,
}) => {
  const heading =
    type === 'exchange'
      ? `We need to *exchange* the following spare part (*${issueCode}* · Batch ${batchCode}):`
      : type === 'rejection'
        ? `We could not accept the following spare part at delivery (*${issueCode}* · Batch ${batchCode}):`
        : `We are *returning* the following spare part (*${issueCode}* · Batch ${batchCode}):`;

  const lines = [
    `Hello ${vendorName || 'Sir'},`,
    '',
    heading,
    '',
    `*${refCode} — ${deviceLabel}*`,
    `• Part: ${partName} — Qty: ${qty}`,
    `• Reason: ${reasonLabel}`,
  ];
  if (note && String(note).trim()) {
    lines.push(`• Note: ${String(note).trim()}`);
  }
  lines.push(
    '',
    type === 'exchange'
      ? 'Please arrange the correct replacement and confirm availability. Thank you!'
      : 'Please collect the part and update your records accordingly. Thank you!'
  );
  return lines.join('\n');
};

export const buildWhatsAppUrl = (mobile, message) => {
  const phone = formatWhatsAppPhone(mobile);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
};

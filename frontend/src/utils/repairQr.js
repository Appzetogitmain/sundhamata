// Strict QR payload format printed on Repair Acknowledgement Receipt slips:
// SM-REPAIR:<24-hex Mongo ObjectId>:<REP-001>
const REPAIR_SLIP_QR_REGEX = /^SM-REPAIR:([a-f0-9]{24}):(REP-\d{3,9})$/i;

export const buildRepairSlipQrValue = (job) => {
  if (!job?.id || !job?.jobCode) return '';
  return `SM-REPAIR:${String(job.id).trim()}:${String(job.jobCode).trim().toUpperCase()}`;
};

/**
 * Accepts only QR payloads generated for repair slips.
 * Returns `{ id, jobCode }` or `null` for coupons, URLs, or any other QR code.
 */
export const parseRepairSlipQrValue = (raw) => {
  const value = String(raw ?? '').trim();
  const match = REPAIR_SLIP_QR_REGEX.exec(value);
  if (!match) return null;
  return {
    id: match[1].toLowerCase(),
    jobCode: match[2].toUpperCase(),
  };
};

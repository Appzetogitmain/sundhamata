/**
 * Single source of truth for product highlights shown to customers and mirrored in Admin.
 */
export const buildDefaultProductHighlights = (p) =>
  [
    '100% Genuine Brand-Sealed Product',
    p?.warrantyMonths ? `${p.warrantyMonths} Months Brand Warranty` : 'GST Tax Invoice Included',
    p?.brand && p?.model ? `${p.brand} ${p.model}` : null,
    'Store Support & Easy Warranty Claims',
  ].filter(Boolean);

export const resolveProductHighlights = (p) =>
  p?.highlights?.length ? p.highlights : buildDefaultProductHighlights(p);

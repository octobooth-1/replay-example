// Fixed demo data. Every amount is an integer number of cents, so each calculation
// is exact and identical on every machine.
export const CATALOG = Object.freeze({
  currency: 'USD',
  product: Object.freeze({
    sku: 'EX-DP-24',
    name: 'Everyday Daypack 24L',
    description: 'Water-resistant daypack with a padded laptop sleeve.',
    unitPriceCents: 6000,
    minQuantity: 1,
    maxQuantity: 10,
  }),
  coupons: Object.freeze({
    SAVE20: Object.freeze({ code: 'SAVE20', percentOff: 20 }),
  }),
  shipping: Object.freeze({
    flatRateCents: 800,
    freeThresholdCents: 10000,
  }),
  orderReference: 'EX-1001',
});

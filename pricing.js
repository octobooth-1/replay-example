import { CATALOG } from './catalog.js';

export function formatMoney(cents) {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const dollars = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const remainder = String(absolute % 100).padStart(2, '0');
  return `${sign}$${dollars}.${remainder}`;
}

export function findCoupon(code) {
  const normalized = String(code ?? '').trim().toUpperCase();
  return Object.hasOwn(CATALOG.coupons, normalized) ? CATALOG.coupons[normalized] : null;
}

export function quote({ quantity, couponCode = null }) {
  const { product, shipping } = CATALOG;
  const coupon = couponCode ? findCoupon(couponCode) : null;

  const subtotalCents = product.unitPriceCents * quantity;
  const discountCents = coupon ? Math.round((subtotalCents * coupon.percentOff) / 100) : 0;
  const discountedSubtotalCents = subtotalCents - discountCents;

  // Free shipping is earned on what the customer actually pays for the goods,
  // so the threshold is checked against the discounted subtotal.
  const freeShipping = discountedSubtotalCents >= shipping.freeThresholdCents;
  const shippingCents = freeShipping ? 0 : shipping.flatRateCents;

  return {
    quantity,
    couponCode: coupon ? coupon.code : null,
    subtotalCents,
    discountCents,
    discountedSubtotalCents,
    freeShipping,
    shippingCents,
    shortfallCents: Math.max(0, shipping.freeThresholdCents - discountedSubtotalCents),
    totalCents: discountedSubtotalCents + shippingCents,
  };
}

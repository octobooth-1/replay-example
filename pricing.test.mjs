import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findCoupon, formatMoney, quote } from './pricing.js';

describe('formatMoney', () => {
  it('formats whole and fractional dollar amounts', () => {
    assert.equal(formatMoney(0), '$0.00');
    assert.equal(formatMoney(5), '$0.05');
    assert.equal(formatMoney(800), '$8.00');
    assert.equal(formatMoney(10400), '$104.00');
  });

  it('adds thousands separators', () => {
    assert.equal(formatMoney(123456), '$1,234.56');
  });

  it('puts the minus sign before the currency symbol', () => {
    assert.equal(formatMoney(-2400), '-$24.00');
  });
});

describe('findCoupon', () => {
  it('matches SAVE20 regardless of case and surrounding whitespace', () => {
    assert.equal(findCoupon('SAVE20').percentOff, 20);
    assert.equal(findCoupon('  save20 ').code, 'SAVE20');
  });

  it('rejects unknown and empty codes', () => {
    assert.equal(findCoupon('SAVE30'), null);
    assert.equal(findCoupon(''), null);
    assert.equal(findCoupon(undefined), null);
  });
});

describe('quote', () => {
  it('charges flat-rate shipping on a single daypack', () => {
    assert.deepEqual(quote({ quantity: 1 }), {
      quantity: 1,
      couponCode: null,
      subtotalCents: 6000,
      discountCents: 0,
      discountedSubtotalCents: 6000,
      freeShipping: false,
      shippingCents: 800,
      shortfallCents: 4000,
      totalCents: 6800,
    });
  });

  it('ships two daypacks free when no coupon is applied', () => {
    const result = quote({ quantity: 2 });
    assert.equal(result.subtotalCents, 12000);
    assert.equal(result.shippingCents, 0);
    assert.equal(result.totalCents, 12000);
  });

  it('keeps flat-rate shipping on one daypack with SAVE20', () => {
    assert.deepEqual(quote({ quantity: 1, couponCode: 'SAVE20' }), {
      quantity: 1,
      couponCode: 'SAVE20',
      subtotalCents: 6000,
      discountCents: 1200,
      discountedSubtotalCents: 4800,
      freeShipping: false,
      shippingCents: 800,
      shortfallCents: 5200,
      totalCents: 5600,
    });
  });

  it('ships three daypacks free with SAVE20', () => {
    const result = quote({ quantity: 3, couponCode: 'SAVE20' });
    assert.equal(result.subtotalCents, 18000);
    assert.equal(result.discountCents, 3600);
    assert.equal(result.discountedSubtotalCents, 14400);
    assert.equal(result.freeShipping, true);
    assert.equal(result.shippingCents, 0);
    assert.equal(result.totalCents, 14400);
  });

  it('ignores a coupon code it does not recognise', () => {
    assert.equal(quote({ quantity: 1, couponCode: 'SAVE30' }).totalCents, 6800);
  });

  // Acceptance case: free shipping is judged on the discounted subtotal.
  it('SAVE20 on two daypacks drops the order below the $100.00 free-shipping threshold', () => {
    const result = quote({ quantity: 2, couponCode: 'SAVE20' });
    assert.equal(result.subtotalCents, 12000, 'subtotal');
    assert.equal(result.discountCents, 2400, 'discount');
    assert.equal(result.discountedSubtotalCents, 9600, 'discounted subtotal');
    assert.equal(result.shippingCents, 800, 'shipping must be charged: $96.00 is under $100.00');
    assert.equal(result.totalCents, 10400, 'total');
    assert.equal(result.freeShipping, false, 'free shipping');
  });
});

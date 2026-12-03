import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildView, createInitialState, reduce } from './checkout.js';

const apply = (state, ...events) => events.reduce(reduce, state);

describe('initial view', () => {
  it('shows one daypack with flat-rate shipping and nothing discounted', () => {
    const view = buildView(createInitialState());

    assert.equal(view.quantity, 1);
    assert.equal(view.texts['product-name'], 'Everyday Daypack 24L');
    assert.equal(view.texts.subtotal, '$60.00');
    assert.equal(view.texts['shipping-amount'], '$8.00');
    assert.equal(view.texts['shipping-note'], 'Spend $40.00 more to get free shipping.');
    assert.equal(view.texts['order-total'], '$68.00');
    assert.equal(view.texts['coupon-message'], '');
    assert.deepEqual(view.show, { discount: false, 'free-shipping': false, confirmation: false });
  });
});

describe('quantity', () => {
  it('follows valid input while the user types', () => {
    const state = apply(createInitialState(), { type: 'set-quantity', value: '3', commit: false });
    assert.equal(state.quantity, 3);
  });

  it('ignores empty, non-numeric and out-of-range input until the edit is committed', () => {
    const initial = createInitialState();
    for (const value of ['', 'abc', '1.5', '0', '11', '-2']) {
      assert.equal(reduce(initial, { type: 'set-quantity', value, commit: false }), initial, value);
    }
  });

  it('clamps committed values into the allowed range', () => {
    const commit = (value) => reduce(createInitialState(), { type: 'set-quantity', value, commit: true });
    assert.equal(commit('0').quantity, 1);
    assert.equal(commit('-4').quantity, 1);
    assert.equal(commit('99').quantity, 10);
    assert.equal(commit('7').quantity, 7);
  });

  it('ignores committed text that is not a whole number', () => {
    const initial = createInitialState();
    assert.equal(reduce(initial, { type: 'set-quantity', value: 'abc', commit: true }), initial);
  });
});

describe('coupon', () => {
  it('applies SAVE20 case-insensitively and shows the discount rows', () => {
    const state = apply(
      createInitialState(),
      { type: 'set-quantity', value: '1', commit: true },
      { type: 'apply-coupon', value: ' save20 ' },
    );
    const view = buildView(state);

    assert.equal(view.couponStatus, 'success');
    assert.equal(view.texts['coupon-message'], 'SAVE20 applied: 20% off');
    assert.equal(view.texts['discount-label'], 'Discount (SAVE20)');
    assert.equal(view.texts['discount-amount'], '-$12.00');
    assert.equal(view.texts['discounted-subtotal'], '$48.00');
    assert.equal(view.texts['shipping-amount'], '$8.00');
    assert.equal(view.texts['shipping-note'], 'Spend $52.00 more to get free shipping.');
    assert.equal(view.texts['order-total'], '$56.00');
    assert.equal(view.show.discount, true);
  });

  it('shows free shipping once the discounted subtotal reaches the threshold', () => {
    const view = buildView(
      apply(
        createInitialState(),
        { type: 'set-quantity', value: '3', commit: true },
        { type: 'apply-coupon', value: 'SAVE20' },
      ),
    );

    assert.equal(view.texts.subtotal, '$180.00');
    assert.equal(view.texts['discount-amount'], '-$36.00');
    assert.equal(view.texts['discounted-subtotal'], '$144.00');
    assert.equal(view.texts['shipping-amount'], '$0.00');
    assert.equal(view.texts['shipping-note'], 'Your order qualifies for free shipping.');
    assert.equal(view.texts['order-total'], '$144.00');
    assert.equal(view.show['free-shipping'], true);
  });

  it('keeps the applied coupon when a later code is rejected', () => {
    const state = apply(
      createInitialState(),
      { type: 'apply-coupon', value: 'SAVE20' },
      { type: 'apply-coupon', value: 'NOPE' },
    );
    const view = buildView(state);

    assert.equal(state.couponCode, 'SAVE20');
    assert.equal(view.couponStatus, 'error');
    assert.equal(view.texts['coupon-message'], 'Coupon code not recognized');
    assert.equal(view.show.discount, true);
  });

  it('asks for a code when the field is empty', () => {
    const view = buildView(apply(createInitialState(), { type: 'apply-coupon', value: '   ' }));

    assert.equal(view.couponStatus, 'error');
    assert.equal(view.texts['coupon-message'], 'Enter a coupon code');
    assert.equal(view.show.discount, false);
  });
});

describe('order', () => {
  it('locks the cart and shows the confirmation', () => {
    const ordered = apply(
      createInitialState(),
      { type: 'set-quantity', value: '3', commit: true },
      { type: 'apply-coupon', value: 'SAVE20' },
      { type: 'place-order' },
    );
    const view = buildView(ordered);

    assert.equal(view.ordered, true);
    assert.equal(view.show.confirmation, true);
    assert.equal(view.texts['confirmation-total'], '$144.00');
    assert.equal(view.texts['order-reference'], 'EX-1001');

    assert.equal(reduce(ordered, { type: 'set-quantity', value: '1', commit: true }), ordered);
    assert.equal(reduce(ordered, { type: 'apply-coupon', value: 'NOPE' }), ordered);
  });

  it('leaves the confirmation hidden until an order is placed', () => {
    const view = buildView(createInitialState());
    assert.equal(view.show.confirmation, false);
    assert.equal(view.texts['confirmation-total'], '');
  });
});

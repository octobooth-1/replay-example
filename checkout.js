// Pure checkout model: state updates plus the exact text every data-testid hook shows.
// It has no DOM access, so the same code runs in the browser and under `node --test`.
import { CATALOG } from './catalog.js';
import { findCoupon, formatMoney, quote } from './pricing.js';

const { product } = CATALOG;

export function createInitialState() {
  return {
    quantity: product.minQuantity,
    couponCode: null,
    couponStatus: 'idle',
    couponMessage: '',
    ordered: false,
  };
}

function parseQuantity(value) {
  const text = String(value ?? '').trim();
  return /^-?\d+$/.test(text) ? Number(text) : null;
}

export function reduce(state, event) {
  if (state.ordered) return state;

  switch (event.type) {
    case 'set-quantity': {
      const parsed = parseQuantity(event.value);
      if (parsed === null) return state;

      const inRange = parsed >= product.minQuantity && parsed <= product.maxQuantity;
      if (!inRange && !event.commit) return state;

      const quantity = Math.min(product.maxQuantity, Math.max(product.minQuantity, parsed));
      return { ...state, quantity };
    }

    case 'apply-coupon': {
      const code = String(event.value ?? '').trim();
      if (code === '') {
        return { ...state, couponStatus: 'error', couponMessage: 'Enter a coupon code' };
      }

      const coupon = findCoupon(code);
      if (!coupon) {
        return { ...state, couponStatus: 'error', couponMessage: 'Coupon code not recognized' };
      }

      return {
        ...state,
        couponCode: coupon.code,
        couponStatus: 'success',
        couponMessage: `${coupon.code} applied: ${coupon.percentOff}% off`,
      };
    }

    case 'place-order':
      return { ...state, ordered: true };

    default:
      return state;
  }
}

export function buildView(state) {
  const result = quote({ quantity: state.quantity, couponCode: state.couponCode });
  const hasDiscount = result.discountCents > 0;

  return {
    quantity: state.quantity,
    ordered: state.ordered,
    couponStatus: state.couponStatus,
    // Elements marked data-show="<name>" are visible only while the flag is true.
    show: {
      discount: hasDiscount,
      'free-shipping': result.freeShipping,
      confirmation: state.ordered,
    },
    // Exact text content of each data-testid hook.
    texts: {
      'product-name': product.name,
      'product-price': formatMoney(product.unitPriceCents),
      subtotal: formatMoney(result.subtotalCents),
      'discount-label': hasDiscount ? `Discount (${result.couponCode})` : 'Discount',
      'discount-amount': hasDiscount ? `-${formatMoney(result.discountCents)}` : formatMoney(0),
      'discounted-subtotal': formatMoney(result.discountedSubtotalCents),
      'shipping-amount': formatMoney(result.shippingCents),
      'shipping-note': result.freeShipping
        ? 'Your order qualifies for free shipping.'
        : `Spend ${formatMoney(result.shortfallCents)} more to get free shipping.`,
      'order-total': formatMoney(result.totalCents),
      'coupon-message': state.couponMessage,
      'confirmation-total': state.ordered ? formatMoney(result.totalCents) : '',
      'order-reference': CATALOG.orderReference,
    },
  };
}

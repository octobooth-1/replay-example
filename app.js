import { buildView, createInitialState, reduce } from './checkout.js';

const byTestId = (testId) => document.querySelector(`[data-testid="${testId}"]`);

const root = byTestId('checkout');
const quantityInput = byTestId('product-quantity');
const couponForm = byTestId('coupon-form');
const couponInput = byTestId('coupon-input');
const applyButton = byTestId('apply-coupon');
const placeOrderButton = byTestId('place-order');
const couponMessage = byTestId('coupon-message');

let state = createInitialState();

function render({ syncQuantity = false } = {}) {
  const view = buildView(state);

  for (const [testId, text] of Object.entries(view.texts)) {
    const element = byTestId(testId);
    if (element && element.textContent !== text) element.textContent = text;
  }

  for (const [name, visible] of Object.entries(view.show)) {
    for (const element of document.querySelectorAll(`[data-show="${name}"]`)) {
      element.hidden = !visible;
    }
  }

  couponMessage.dataset.status = view.couponStatus;

  // Only rewrite the field when the user has finished editing, never mid-keystroke.
  if (syncQuantity) quantityInput.value = String(view.quantity);

  for (const control of [quantityInput, couponInput, applyButton, placeOrderButton]) {
    control.disabled = view.ordered;
  }
}

function dispatch(event, options) {
  state = reduce(state, event);
  render(options);
}

quantityInput.addEventListener('input', () => {
  dispatch({ type: 'set-quantity', value: quantityInput.value, commit: false });
});

quantityInput.addEventListener('change', () => {
  dispatch(
    { type: 'set-quantity', value: quantityInput.value, commit: true },
    { syncQuantity: true },
  );
});

couponForm.addEventListener('submit', (event) => {
  event.preventDefault();
  dispatch({ type: 'apply-coupon', value: couponInput.value });
});

placeOrderButton.addEventListener('click', () => {
  dispatch({ type: 'place-order' }, { syncQuantity: true });
});

render({ syncQuantity: true });
root.dataset.ready = 'true';

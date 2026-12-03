// Acceptance test: replays every journey in replay.config.json against the pure checkout
// model (the same code the page runs) and compares the exact text of each asserted hook.
// It does not drive a browser; a real-browser run of the same journey is what Replay does.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

import { buildView, createInitialState, reduce } from './checkout.js';

const config = JSON.parse(await readFile(new URL('./replay.config.json', import.meta.url), 'utf8'));
const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');

const ACTION_FIELDS = {
  goto: ['path'],
  click: ['testId'],
  fill: ['testId', 'value'],
  select: ['testId', 'value'],
  check: ['testId'],
  uncheck: ['testId'],
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const countHook = (testId) =>
  (html.match(new RegExp(`\\sdata-testid="${escapeRegExp(testId)}"`, 'g')) ?? []).length;

function prerenderedText(testId) {
  const match = html.match(
    new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*?\\sdata-testid="${escapeRegExp(testId)}"[^>]*>([^<]*)</\\1>`),
  );
  assert.ok(match, `data-testid="${testId}" must be a leaf element that contains only text`);
  return match[2];
}

function createDriver() {
  let state = createInitialState();
  let couponDraft = '';

  return {
    perform(action) {
      if (action.type === 'goto' && ['/', '/index.html'].includes(action.path)) {
        state = createInitialState();
        couponDraft = '';
      } else if (action.type === 'fill' && action.testId === 'product-quantity') {
        // Typing fires "input"; leaving the field fires "change".
        state = reduce(state, { type: 'set-quantity', value: action.value, commit: false });
        state = reduce(state, { type: 'set-quantity', value: action.value, commit: true });
      } else if (action.type === 'fill' && action.testId === 'coupon-input') {
        couponDraft = action.value;
      } else if (action.type === 'click' && action.testId === 'apply-coupon') {
        state = reduce(state, { type: 'apply-coupon', value: couponDraft });
      } else if (action.type === 'click' && action.testId === 'place-order') {
        state = reduce(state, { type: 'place-order' });
      } else {
        throw new Error(`The model driver does not support ${JSON.stringify(action)}`);
      }
    },
    rendered: () => buildView(state).texts,
  };
}

describe('replay.config.json', () => {
  it('declares the launch command, ready path and viewport', () => {
    assert.equal(config.version, 1);
    assert.deepEqual(config.app, { command: ['node', 'server.mjs'], readyPath: '/' });
    assert.deepEqual(config.viewport, { width: 1280, height: 900 });
  });

  it('only uses known actions and exact-text assertions', () => {
    assert.ok(config.journeys.length > 0, 'at least one journey');

    for (const journey of config.journeys) {
      assert.match(journey.id, /^[a-z0-9-]+$/);
      assert.ok(journey.steps.length > 0, `${journey.id} has steps`);

      for (const step of journey.steps) {
        assert.ok(step.actions.length > 0, `${step.id} has actions`);

        for (const action of step.actions) {
          const fields = ACTION_FIELDS[action.type];
          assert.ok(fields, `${step.id}: unknown action type "${action.type}"`);
          for (const field of fields) {
            assert.equal(typeof action[field], 'string', `${step.id}: ${action.type} needs "${field}"`);
          }
        }

        for (const assertion of step.assertions) {
          assert.equal(typeof assertion.testId, 'string', step.id);
          assert.equal(typeof assertion.equals, 'string', step.id);
        }
      }
    }
  });

  it('only targets hooks that appear exactly once in index.html', () => {
    const testIds = new Set();
    for (const journey of config.journeys) {
      for (const step of journey.steps) {
        for (const action of step.actions) if (action.testId) testIds.add(action.testId);
        for (const assertion of step.assertions) testIds.add(assertion.testId);
      }
    }

    for (const testId of testIds) {
      assert.equal(countHook(testId), 1, `data-testid="${testId}" must appear exactly once`);
    }
  });
});

describe('index.html hooks', () => {
  const initialTexts = buildView(createInitialState()).texts;
  const controlHooks = [
    'checkout',
    'product-quantity',
    'coupon-form',
    'coupon-input',
    'apply-coupon',
    'place-order',
    'order-confirmation',
  ];

  it('declares every control and text hook exactly once', () => {
    for (const testId of [...controlHooks, ...Object.keys(initialTexts)]) {
      assert.equal(countHook(testId), 1, `data-testid="${testId}" must appear exactly once`);
    }
  });

  for (const [testId, text] of Object.entries(initialTexts)) {
    it(`pre-renders "${testId}" as ${JSON.stringify(text)}`, () => {
      assert.equal(prerenderedText(testId), text);
    });
  }

  it('limits the quantity input to the product range', () => {
    const tag = html.match(/<input\b[^>]*\sdata-testid="product-quantity"[^>]*>/)?.[0];
    assert.ok(tag, 'quantity input');
    for (const attribute of ['type="number"', 'min="1"', 'max="10"', 'value="1"']) {
      assert.ok(tag.includes(attribute), `quantity input needs ${attribute}`);
    }
  });
});

for (const journey of config.journeys) {
  describe(`journey "${journey.id}": ${journey.name}`, () => {
    const driver = createDriver();

    for (const step of journey.steps) {
      it(`${step.id} - ${step.name}`, () => {
        for (const action of step.actions) driver.perform(action);

        const rendered = driver.rendered();
        const expected = {};
        const actual = {};
        for (const { testId, equals } of step.assertions) {
          expected[testId] = equals;
          actual[testId] = rendered[testId];
        }

        assert.deepEqual(actual, expected, `step "${step.id}" rendered text that differs from replay.config.json`);
      });
    }
  });
}

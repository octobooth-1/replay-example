# replay-example

Deterministic public application and regression pull request for Replay behavioral reviews.

> [!WARNING]
> This repository exists to demonstrate catching regressions. Its open pull request
> **intentionally contains a subtle functional regression** that sits next to genuine visual
> improvements. **Do not merge it.** `main` is the correct baseline and must stay as it is.

## What this is

A one-product checkout page written in plain HTML, CSS and JavaScript and served by a
dependency-free Node script. All data is fixed, so the same steps always produce the same text
and the same pixels: no network access, no clock, no randomness, no storage, no animation.

| Item     | Value                                                               |
| -------- | ------------------------------------------------------------------- |
| Product  | Everyday Daypack 24L, $60.00 each (1 to 10 per order)               |
| Coupon   | `SAVE20` takes 20% off the subtotal                                 |
| Shipping | $8.00, free when the **discounted** subtotal is $100.00 or more     |
| Tax      | none                                                                |

| Quantity | Coupon   | Subtotal | Discount | Shipping | Total   |
| -------- | -------- | -------- | -------- | -------- | ------- |
| 1        | none     | $60.00   | $0.00    | $8.00    | $68.00  |
| 2        | none     | $120.00  | $0.00    | $0.00    | $120.00 |
| 2        | `SAVE20` | $120.00  | -$24.00  | $8.00    | $104.00 |
| 3        | `SAVE20` | $180.00  | -$36.00  | $0.00    | $144.00 |

With two items and `SAVE20` the discounted subtotal is $96.00, which is under the $100.00
free-shipping threshold, so shipping is charged and the total is $104.00.

## Run it

Requires Node.js 20 or newer. There is nothing to install.

```sh
node server.mjs          # http://127.0.0.1:4173
PORT=0 node server.mjs   # pick a free port; the URL is printed
```

| Variable | Default     | Meaning                                  |
| -------- | ----------- | ---------------------------------------- |
| `PORT`   | `4173`      | Port to listen on, `0` for any free port |
| `HOST`   | `127.0.0.1` | Interface to bind                        |

Once the server is ready it prints one line:

```text
replay-example-checkout listening on http://127.0.0.1:4173
```

`GET /` is the page and `GET /healthz` answers `{"status":"ok"}`. Only the app's own files are
served, always from the directory that contains `server.mjs`, and every response is sent with
`Cache-Control: no-store`.

## Test it

```sh
node --test
```

| File                    | Covers                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------- |
| `pricing.test.mjs`      | Money formatting, coupons and quotes, including the $104.00 acceptance case         |
| `checkout.test.mjs`     | The page model: quantity, coupon and order handling and the text of every hook      |
| `acceptance.test.mjs`   | Replays `replay.config.json` against the page model and checks the hooks in the HTML |
| `server.test.mjs`       | The static server, `PORT`/`HOST` handling and the no-network/clock/random guard     |

The acceptance test drives the page model, not a browser. A real browser run of the same journey
is what a behavioral diff tool does.

## Hooks

Elements carry stable `data-testid` attributes that never change between versions of the page.

| Hook                                              | Element                                  |
| ------------------------------------------------- | ---------------------------------------- |
| `product-quantity`                                | Quantity input (number, 1 to 10)         |
| `coupon-input`, `apply-coupon`                    | Coupon field and its submit button       |
| `place-order`                                     | Place order button                       |
| `subtotal`, `discount-amount`, `discounted-subtotal` | Order summary amounts                 |
| `shipping-amount`, `order-total`                  | Shipping and total                       |
| `coupon-message`, `shipping-note`                 | Feedback messages                        |
| `confirmation-total`, `order-reference`           | Shown after the order is placed          |

## replay.config.json

Everything a runner needs to launch the app and replay a user journey, at the repository root:

```jsonc
{
  "version": 1,
  "app": { "command": ["node", "server.mjs"], "readyPath": "/" },
  "viewport": { "width": 1280, "height": 900 },
  "journeys": [
    {
      "id": "coupon-free-shipping-threshold",
      "name": "...",
      "steps": [
        {
          "id": "apply-coupon",
          "name": "...",
          "actions": [
            { "type": "fill", "testId": "coupon-input", "value": "SAVE20" },
            { "type": "click", "testId": "apply-coupon" }
          ],
          "assertions": [{ "testId": "order-total", "equals": "$104.00" }]
        }
      ]
    }
  ]
}
```

- Actions run in order. `goto` takes a relative `path`; `click`, `fill`, `select`, `check` and
  `uncheck` target an element by `testId`, and `fill` and `select` also take a `value`.
- Assertions compare the exact rendered text of the element with that `testId` using `equals`.
- Each step is captured after its actions run. The same config from the base commit is used for
  every ref being compared.

## License

[MIT](LICENSE)

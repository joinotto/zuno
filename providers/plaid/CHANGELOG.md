# @ottoai/zuno-plaid

## 0.1.0-alpha.1

### Minor Changes

- e0ea199: Apply the `retry` option to operations that only read data. The client ignored the
  option. Set `maxAttempts` to `1` to keep the earlier behavior.

  Set `retryable` and `retryAfterMs` on `PlaidApiError`, and add `isRateLimit`.

### Patch Changes

- Updated dependencies [e0ea199]
  - @ottoai/zuno@0.2.0

## 0.1.0-alpha.0

### Minor Changes

- Add the first Plaid client with Link, Item, account, Auth, transaction, recurring transaction,
  statement, investment, Asset Report, enrichment, processor, identity, liability, institution, and
  webhook operations.

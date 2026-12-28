---
'@ottoai/zuno-plaid': minor
---

Apply the `retry` option to operations that only read data. The client ignored the option. Set
`maxAttempts` to `1` to keep the earlier behavior.

Set `retryable` and `retryAfterMs` on `PlaidApiError`, and add `isRateLimit`.

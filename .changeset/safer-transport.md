---
'@ottoai/zuno': minor
---

Correct timeouts, cancellation, retries, and credential handling.

Changes that can affect an application:

- Default headers go only to the origin of `baseUrl`. Set the headers on the request for a different
  origin.
- An error in a hook or a parser reaches the caller without a change. It was a `ConnectionError`.
- `retryable` is `false` for a write that can create a duplicate.
- The transport does not retry when `Retry-After` is longer than `maxDelayMs`.

Fixes:

- Apply the timeout to the response body.
- Do not repeat a cancelled request.
- Redact `secret`, `token`, and named provider tokens.

Additions:

- Add `TransportOptions.requestIdHeaders`. The core package no longer reads the QuickBooks header.
- Add `TransportRequest.safe` and `ProviderApiError.retryAfterMs`.

# @ottoai/zuno

## 0.2.0

### Minor Changes

- e0ea199: Correct timeouts, cancellation, retries, and credential handling.

  Changes that can affect an application:

  - Default headers go only to the origin of `baseUrl`. Set the headers on the request for a
    different origin.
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

## 0.1.2

### Patch Changes

- 4dcf334: Publish the complete Zuno project guide on the npm package page.

## 0.1.1

### Patch Changes

- 5654553: Publish the current stable package documentation on npm.

## 0.1.0

### Minor Changes

- f6c83f1: Publish the first experimental Zuno packages with transport, OAuth, testing, and provider
  metadata.

### Patch Changes

- Publish the stable 0.1 SDK packages. Add the QuickBooks OAuth client, provider client, accounting
  operations, accounting compatibility mappings, and provider documentation.
- d70c5db: Document the alpha installation channel and distinguish available packages from planned
  packages.

## 0.1.0-alpha.1

### Patch Changes

- 678f1d3: Document the alpha installation channel and distinguish available packages from planned
  packages.

## 0.1.0-alpha.0

### Minor Changes

- Publish the first experimental Zuno packages with transport, OAuth, testing, and provider
  metadata.

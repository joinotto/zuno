# @ottoai/zuno-quickbooks

## 0.2.0

### Minor Changes

- e0ea199: Correct transaction direction, contacts, lookups, and OAuth errors.

  Changes that can affect an application:

  - A temporary OAuth failure is no longer an `AuthenticationError`.
  - `transactionQueryConcurrency` must be an integer of 1 or more.
  - `includeTransactionIds` returns IDs that match transaction legs.
  - `ContactQueryParams.orgId` is removed. A list with this filter was always empty.

  Fixes:

  - Use the ledger debit and credit columns for the direction of a transaction.
  - Map customers on credit memos, refunds, and purchases as customers.
  - Keep transactions that use inactive accounts or items.
  - Find a transaction by its ID, and find a report by the period in its ID.
  - Set `createdAt`, `updatedAt`, `currency`, and `exchangeRate` on transactions.
  - Return all lines of a split transaction on the debit leg.
  - Keep the display name when `patchContact` changes only the company name.
  - Remove tokens from OAuth error bodies.
  - Collect report transaction IDs in linear time.

  Additions:

  - Add `decodeTransactionLegId`.

- 453f706: Correct QuickBooks reports and transactions.

  Changes that can affect an application:

  - Profit and loss, balance sheet, cash flow, and trial balance reports now exclude the `endLt`
    date.
  - Profit and loss and cash flow reports no longer include transaction IDs by default. Set
    `includeTransactionIds` to add the IDs.

  Fixes:

  - Read the complete General Ledger when QuickBooks cuts off a large report.
  - Read the transaction General Ledger with the accrual method.
  - Read credit card payments from the documented QuickBooks response fields.
  - Set `reference` to the document number for all transaction types.

  Additions:

  - Add `getGeneralLedger`.
  - Add the `pageSizes` client option.

### Patch Changes

- 8541e6a: Reject `listCategories` when classes or departments fail for a temporary reason instead
  of returning a partial or empty list.
- Updated dependencies [e0ea199]
  - @ottoai/zuno@0.2.0
  - @ottoai/zuno-oauth@0.1.1

## 0.1.1

### Patch Changes

- 10d42a4: Export the accounting compatibility client and its types from the package root.

## 0.1.0

### Minor Changes

- f6c83f1: Publish the first experimental Zuno packages with transport, OAuth, testing, and provider
  metadata.

### Patch Changes

- Publish the stable 0.1 SDK packages. Add the QuickBooks OAuth client, provider client, accounting
  operations, accounting compatibility mappings, and provider documentation.
- d70c5db: Document the alpha installation channel and distinguish available packages from planned
  packages.
- Updated dependencies
- Updated dependencies [d70c5db]
- Updated dependencies [f6c83f1]
  - @ottoai/zuno@0.1.0
  - @ottoai/zuno-oauth@0.1.0

## 0.1.0-alpha.1

### Patch Changes

- 678f1d3: Document the alpha installation channel and distinguish available packages from planned
  packages.
- Updated dependencies [678f1d3]
  - @ottoai/zuno@0.1.0-alpha.1
  - @ottoai/zuno-oauth@0.1.0-alpha.1

## 0.1.0-alpha.0

### Minor Changes

- Publish the first experimental Zuno packages with transport, OAuth, testing, and provider
  metadata.

### Patch Changes

- Updated dependencies
  - @ottoai/zuno@0.1.0-alpha.0
  - @ottoai/zuno-oauth@0.1.0-alpha.0

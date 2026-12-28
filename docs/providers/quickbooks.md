# QuickBooks Provider

## Purpose

The QuickBooks provider connects a Node.js application to QuickBooks Online.

The `@ottoai/zuno/quickbooks` entry point supplies provider-native access and the optional
accounting compatibility client. The compatibility entry point remains available for existing
consumers.

## Supported Environments

- QuickBooks Online sandbox
- QuickBooks Online production

## Supported Operations

The provider supports:

- OAuth authorization, code exchange, refresh, and revocation
- company information
- accounts
- customers and suppliers
- classes and departments
- accounting transactions
- deleted transaction discovery with CDC
- profit and loss
- balance sheet
- cash flow
- trial balance
- General Ledger
- grouped reports

The provider does not implement QuickBooks webhooks in version `0.2`.

## Token Handling

QuickBooks can rotate a refresh token during refresh. The application must commit the new token
before it discards the old token.

Use one refresh lock for each connection. Do not let two workers refresh the same connection at the
same time.

The SDK requests one forced token refresh after a `401` response. The supplied access-token function
must persist a rotated refresh token.

A temporary failure of the token endpoint is a `ProviderApiError`, `RateLimitError`, `TimeoutError`,
or `ConnectionError`. Only an `AuthenticationError` means that QuickBooks rejected the credentials.
Do not disconnect a user after a temporary failure.

## Date Ranges

Compatibility report and transaction operations accept:

- `startGte` as an inclusive start date
- `endLt` as an exclusive end date

The client converts an exclusive end date to the inclusive QuickBooks report end date.

An empty report date range requests all available provider data.

## Transactions

The client queries supported native QuickBooks transaction entities. It also uses the General Ledger
report when native entities do not supply complete double-entry data.

The compatibility mapper:

- creates debit and credit legs
- preserves QuickBooks transaction IDs
- maps account and split-account relationships
- maps customers and suppliers
- reconciles transaction direction
- keeps source payloads in `raw`
- keeps the QuickBooks document number in `reference`

A transaction with many lines keeps `accountId` of the first line. Read `lineitems` on the debit leg
for all accounts. When the lines do not add up to the total, `lineitems` contains only the total.

The client reads the General Ledger with the accrual method. The accrual method includes unpaid
invoices and bills.

QuickBooks returns at most 1,000 entities for each query. Set `pageSizes` to request smaller pages
for one entity:

```ts
const accounting = new QuickBooksAccountingClient(provider, {
  pageSizes: { Deposit: 100 },
})
```

## Reports

The report mapper preserves report sections even when an amount is zero. This behavior keeps cost of
goods sold, utilities, investing, and other valid sections.

Set `includeTransactionIds` to add General Ledger transaction IDs to profit and loss and cash flow
rows. The option also reads the full General Ledger. An ID matches the ID of a transaction leg when
the full amount is in one account. For a split transaction, compare the results of
`decodeTransactionLegId()`.

## General Ledger

`getGeneralLedger` returns the provider-native report. It accepts:

- `startGte` and `endLt`
- `accountingMethod` as `Accrual` or `Cash`
- `columns` as a list of QuickBooks column types

QuickBooks stops a report near 400,000 cells. The client then reads shorter date ranges and joins
the rows. The client rejects the request when one day exceeds the limit.

Read the
[General Ledger reference](https://developer.intuit.com/app/developer/qbo/docs/api/accounting/report-entities/generalledger)
for the supported column types.

## Support

The provider has the `community` support level. `geekfarmer` is the named provider maintainer.

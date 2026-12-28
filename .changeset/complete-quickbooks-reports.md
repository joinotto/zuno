---
'@ottoai/zuno-quickbooks': minor
---

Correct QuickBooks reports and transactions.

Changes that can affect an application:

- Profit and loss, balance sheet, cash flow, and trial balance reports now exclude the `endLt` date.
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

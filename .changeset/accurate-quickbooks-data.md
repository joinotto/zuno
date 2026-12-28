---
'@ottoai/zuno-quickbooks': minor
---

Correct transaction direction, contacts, lookups, and OAuth errors.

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

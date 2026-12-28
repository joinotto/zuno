# Changelog

## 0.3.1

### Patch Changes

- Return QuickBooks transactions that show `-Split-` on every General Ledger row, for example a
  sales tax payment. `listTransactions` and `mapTransactionReport` omitted them.

## 0.3.0

### Minor Changes

- Publish one package. `@ottoai/zuno` now contains the QuickBooks, Plaid, OAuth, and testing code.

  Replace the import paths. The exported names are the same:

  - `@ottoai/zuno-quickbooks` is `@ottoai/zuno/quickbooks`.
  - `@ottoai/zuno-quickbooks/compatibility` is `@ottoai/zuno/quickbooks`.
  - `@ottoai/zuno-plaid` is `@ottoai/zuno/plaid`.
  - `@ottoai/zuno-oauth` is `@ottoai/zuno/oauth`.
  - `@ottoai/zuno-testing` is `@ottoai/zuno/testing`.

  Then remove the old packages. They receive no more updates.

### Patch Changes

- 5e40a8e: Keep the accounts and securities from every page in `syncAllTransactions`,
  `getAllTransactions`, and `getAllInvestmentTransactions`. The result contained only the records of
  the last page.

## 0.2.0 - 2026-12-28

The separate packages recorded this release. See the changelogs of the
[core](./docs/changelogs/core.md), [QuickBooks](./docs/changelogs/quickbooks.md),
[Plaid](./docs/changelogs/plaid.md), [OAuth](./docs/changelogs/oauth.md), and
[testing](./docs/changelogs/testing.md) packages.

## 0.1.2 - 2026-10-27

### Added

- Added stable-release project documentation.
- Added the Zuno mascot header.
- Added Plaid planning documentation.
- Added HoneyBook discovery documentation.

### Changed

- Updated support, security, contribution, and maintainer guidance for public stable packages.
- Strengthened public-repository checks for private consumer references and operational account
  data.

### Removed

- Removed consumer-specific QuickBooks migration documentation from the public repository.

## 0.1.1 - 2026-10-26

### Changed

- Exported the QuickBooks accounting client and types from the package root.

## 0.1.0 - 2026-10-26

### Added

- Published the shared transport, OAuth, and testing packages.
- Published the stable QuickBooks Online provider.
- Added protected npm publishing with provenance.
- Added continuous integration and security workflows.
- Added project governance, support, security, and contribution policies.
- Added QuickBooks OAuth, transactions, reports, and compatibility mappings.

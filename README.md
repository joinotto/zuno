<p align="center">
  <img src="https://raw.githubusercontent.com/joinotto/zuno/main/docs/assets/zuno-header.svg" alt="Zuno. Provider-native TypeScript integration SDKs." width="100%">
</p>

<p align="center">
  <a href="https://github.com/joinotto/zuno/actions/workflows/ci.yml"><img alt="Continuous integration" src="https://github.com/joinotto/zuno/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/@ottoai/zuno"><img alt="npm version" src="https://img.shields.io/npm/v/%40ottoai%2Fzuno"></a>
  <a href="https://github.com/joinotto/zuno/blob/main/LICENSE"><img alt="Apache License 2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
  <a href="https://github.com/joinotto/zuno/blob/main/SECURITY.md"><img alt="Security policy" src="https://img.shields.io/badge/security-policy-green"></a>
  <a href="https://github.com/joinotto/zuno/actions/workflows/scorecard.yml"><img alt="OpenSSF Scorecard" src="https://github.com/joinotto/zuno/actions/workflows/scorecard.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> ·
  <a href="#entry-points">Entry Points</a> ·
  <a href="#providers">Providers</a> ·
  <a href="https://github.com/joinotto/zuno/blob/main/ROADMAP.md">Roadmap</a> ·
  <a href="https://github.com/joinotto/zuno/blob/main/CONTRIBUTING.md">Contributing</a> ·
  <a href="https://github.com/joinotto/zuno/blob/main/SECURITY.md">Security</a>
</p>

Zuno is an open-source TypeScript project for provider-native integrations. Each provider client
keeps the provider's names, fields, identifiers, and behavior. Zuno does not force unrelated
providers into one universal business model.

QuickBooks Online is the first stable provider. Plaid development is active. HoneyBook is in
discovery.

## Why Zuno

- Install one package and import only the providers that your application uses.
- Keep access to native provider data.
- Use shared transport, OAuth, retry, pagination, and test tools.
- Store tokens and tenant data in your own application.
- Use the package without a hosted Zuno service.

## Quick Start

Install Zuno:

```bash
npm install @ottoai/zuno
```

Create the provider and accounting clients:

```ts
import { QuickBooksAccountingClient, QuickBooksClient } from '@ottoai/zuno/quickbooks'

const provider = new QuickBooksClient({
  environment: 'production',
  getAccessToken: readOrRefreshAccessToken,
  realmId: 'quickbooks-realm-id',
})

const accounting = new QuickBooksAccountingClient(provider)
const accounts = await accounting.listAccounts()
const profitAndLoss = await accounting.listProfitLoss({
  startGte: '2026-01-01',
  endLt: '2027-01-01',
})
```

Your application must validate OAuth state, encrypt tokens, isolate tenants, and store each rotated
refresh token.

## Providers

| Provider          | Import                    | Status    | Support      |
| ----------------- | ------------------------- | --------- | ------------ |
| QuickBooks Online | `@ottoai/zuno/quickbooks` | Stable    | Community    |
| Plaid             | `@ottoai/zuno/plaid`      | Alpha     | Community    |
| HoneyBook         | None                      | Discovery | Not released |

The status describes the Zuno provider. A minor release can change the API of an alpha provider. The
status does not describe provider uptime or provider API access.

## Entry Points

### `@ottoai/zuno`

Shared transport and runtime primitives:

- Fetch-based requests
- timeouts and cancellation
- bounded retries
- pagination
- typed errors
- lifecycle hooks
- provider manifests
- secret redaction

### `@ottoai/zuno/oauth`

Provider-neutral OAuth primitives:

- authorization URLs
- OAuth state and PKCE helpers
- token contracts
- coordinated token refresh
- refresh-lock contracts

### `@ottoai/zuno/quickbooks`

QuickBooks Online operations:

- OAuth exchange, refresh, and revocation
- provider-native API requests
- company information
- accounts, contacts, and categories
- transactions and deleted transaction identifiers
- profit and loss, balance sheet, cash flow, and trial balance reports
- grouped reports
- optional accounting compatibility mappings

### `@ottoai/zuno/plaid`

Plaid banking operations:

- Link token creation and retrieval
- public token exchange and Item operations
- accounts and balances
- Auth account-number retrieval
- Transactions Get, Sync, recurring streams, refresh, and enrichment
- statements and verified PDF downloads
- investment holdings, transactions, and refresh
- Asset Report creation, retrieval, filtering, audit copies, and PDF downloads
- processor token creation and permission updates
- identity and liabilities
- institution retrieval and search
- signed webhook verification and typed event guards

### `@ottoai/zuno/testing`

Development-only provider tools:

- sanitized HTTP recording
- deterministic fixture replay
- memory token providers
- provider manifest checks
- framework-neutral conformance tests

## Package Model

Zuno is one package. Each provider has its own entry point:

```ts
import { createTransport } from '@ottoai/zuno'
import { QuickBooksClient } from '@ottoai/zuno/quickbooks'
import { PlaidClient } from '@ottoai/zuno/plaid'
```

An application loads only the entry points that it imports.

```text
Application
  ├─ owns tenants, tokens, databases, queues, and encryption
  └─ @ottoai/zuno
       ├─ /quickbooks
       ├─ /plaid
       ├─ /oauth
       └─ /testing
```

## Migrate from the Separate Packages

Version `0.3.0` replaces these packages. The exported names are the same.

| Before                                  | After                     |
| --------------------------------------- | ------------------------- |
| `@ottoai/zuno-quickbooks`               | `@ottoai/zuno/quickbooks` |
| `@ottoai/zuno-quickbooks/compatibility` | `@ottoai/zuno/quickbooks` |
| `@ottoai/zuno-plaid`                    | `@ottoai/zuno/plaid`      |
| `@ottoai/zuno-oauth`                    | `@ottoai/zuno/oauth`      |
| `@ottoai/zuno-testing`                  | `@ottoai/zuno/testing`    |

## Project Rules

- Providers use native provider names and fields.
- Applications own tokens, encryption, tenants, databases, and queues.
- Core code contains no accounting, banking, CRM, or storage model.
- Providers do not require a hosted Zuno service.
- Public operations include tests and documentation.
- Logs and fixtures do not contain secrets or customer data.

## Documentation

- [Getting started](https://github.com/joinotto/zuno/blob/main/docs/getting-started.md)
- [API reference](https://github.com/joinotto/zuno/blob/main/docs/api-reference.md)
- [Architecture](https://github.com/joinotto/zuno/blob/main/docs/architecture.md)
- [Product scope](https://github.com/joinotto/zuno/blob/main/docs/product-scope.md)
- [Provider SDK design](https://github.com/joinotto/zuno/blob/main/docs/provider-sdk-design.md)
- [QuickBooks guide](https://github.com/joinotto/zuno/blob/main/docs/providers/quickbooks.md)
- [Plaid plan](https://github.com/joinotto/zuno/blob/main/docs/providers/plaid.md)
- [HoneyBook discovery](https://github.com/joinotto/zuno/blob/main/docs/providers/honeybook.md)
- [Roadmap](https://github.com/joinotto/zuno/blob/main/ROADMAP.md)
- [Contribution guide](https://github.com/joinotto/zuno/blob/main/CONTRIBUTING.md)
- [Support policy](https://github.com/joinotto/zuno/blob/main/SUPPORT.md)
- [Security policy](https://github.com/joinotto/zuno/blob/main/SECURITY.md)
- [Governance](https://github.com/joinotto/zuno/blob/main/GOVERNANCE.md)

## Compatibility

The package requires Node.js `22.18.0` or later and use ESM.

Zuno follows Semantic Versioning. All providers share one version.

## Support

QuickBooks has the `community` support level. `geekfarmer` maintains the provider.

Use GitHub issues for verified defects and GitHub discussions for design questions. Report security
issues through GitHub private vulnerability reporting or `security@joinotto.com`.

## License

Zuno uses the Apache License 2.0. See [LICENSE](https://github.com/joinotto/zuno/blob/main/LICENSE)
and [NOTICE](https://github.com/joinotto/zuno/blob/main/NOTICE).

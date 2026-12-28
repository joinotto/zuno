// SPDX-License-Identifier: Apache-2.0

import { assertProviderManifestConforms } from '../../../src/testing/index.js'
import { describe, expect, it } from 'vitest'
import { plaidManifest } from '../../../src/providers/plaid/index.js'

describe('Plaid manifest', () => {
  it('declares a conforming community banking provider', async () => {
    await expect(assertProviderManifestConforms(plaidManifest)).resolves.toBeUndefined()
    expect(plaidManifest).toMatchObject({
      category: 'banking',
      id: 'plaid',
      support: 'community',
    })
    expect(plaidManifest.capabilities.assets).toContain('downloadReportPdf')
    expect(plaidManifest.capabilities.auth).toContain('get')
    expect(plaidManifest.capabilities.enrich).toContain('transactions')
    expect(plaidManifest.capabilities.investments).toContain('getHoldings')
    expect(plaidManifest.capabilities.statements).toContain('download')
    expect(plaidManifest.capabilities.transactions).toContain('sync')
    expect(plaidManifest.capabilities.webhooks).toContain('verify')
  })
})

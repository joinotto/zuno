// SPDX-License-Identifier: Apache-2.0

import { assertProviderManifestConforms } from '../../../src/testing/index.js'
import { describe, expect, it } from 'vitest'
import { quickBooksManifest } from '../../../src/providers/quickbooks/index.js'

describe('QuickBooks manifest', () => {
  it('declares a conforming community provider boundary', async () => {
    await expect(assertProviderManifestConforms(quickBooksManifest)).resolves.toBeUndefined()
    expect(quickBooksManifest).toMatchObject({
      category: 'accounting',
      id: 'quickbooks',
      support: 'community',
    })
    expect(quickBooksManifest.capabilities).not.toHaveProperty('webhooks')
  })
})

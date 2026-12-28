// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'tsup'

export default defineConfig({
  clean: true,
  dts: true,
  entry: {
    index: 'src/core/index.ts',
    oauth: 'src/oauth/index.ts',
    plaid: 'src/providers/plaid/index.ts',
    quickbooks: 'src/providers/quickbooks/index.ts',
    testing: 'src/testing/index.ts',
  },
  format: 'esm',
  sourcemap: true,
})

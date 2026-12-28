// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config'
import process from 'node:process'

export default defineConfig({
  cacheDir: process.env.VITEST_CACHE_DIR ?? 'node_modules/.vitest',
  test: {
    coverage: {
      exclude: ['src/**/index.ts', 'src/**/manifest.ts'],
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      reportsDirectory: process.env.COVERAGE_DIR ?? 'coverage',
      thresholds: {
        branches: 85,
        functions: 90,
        lines: 90,
        statements: 90,
      },
    },
    include: ['test/**/*.test.ts'],
  },
})

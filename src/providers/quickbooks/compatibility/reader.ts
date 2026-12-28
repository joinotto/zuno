// SPDX-License-Identifier: Apache-2.0

import { ValidationError } from '../../../core/index.js'
import type { QuickBooksClient } from '../client.js'
import { readGeneralLedger } from './general-ledger.js'
import { escapeQueryValue } from './helpers.js'
import type { ReportDates } from './helpers.js'
import { transactionEntities } from './qbo-mapper/native-transaction.js'
import type { AccountQueryParams } from './types.js'

// QuickBooks returns at most 1,000 entities per query.
const MAX_PAGE_SIZE = 1_000

/** The part of `QuickBooksClient` that the accounting operations use. */
export type QuickBooksRequester = Pick<
  QuickBooksClient,
  'companyPath' | 'minorVersion' | 'request' | 'withMinorVersion'
>

/** Reads complete entity lists and reports from QuickBooks. */
export class QuickBooksReader {
  readonly #client: QuickBooksRequester
  readonly #pageSizes: Readonly<Record<string, number>>

  constructor(client: QuickBooksRequester, pageSizes: Readonly<Record<string, number>> = {}) {
    for (const [entity, size] of Object.entries(pageSizes)) {
      if (!Number.isInteger(size) || size < 1 || size > MAX_PAGE_SIZE) {
        throw new ValidationError(`The ${entity} page size must be from 1 to ${MAX_PAGE_SIZE}.`, {
          operation: 'accounting.create',
          provider: 'quickbooks',
        })
      }
    }

    this.#client = client
    this.#pageSizes = pageSizes
  }

  async query(entity: string, params: AccountQueryParams): Promise<Array<Record<string, any>>> {
    const pageSize = Math.min(
      params.limit ?? MAX_PAGE_SIZE,
      this.#pageSizes[entity] ?? MAX_PAGE_SIZE,
    )
    let startPosition = (params.offset ?? 0) + 1
    const rows: Array<Record<string, any>> = []

    while (true) {
      const where = [
        params.updatedGte
          ? `MetaData.LastUpdatedTime >= '${escapeQueryValue(params.updatedGte)}'`
          : undefined,
        params.query,
      ].filter(Boolean)
      const statement = `SELECT * FROM ${entity}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} STARTPOSITION ${startPosition} MAXRESULTS ${pageSize}`
      const payload = await this.#client.request<Record<string, any>>(
        this.#client.withMinorVersion(
          `${this.#client.companyPath('query')}?query=${encodeURIComponent(statement)}`,
        ),
        {},
        `${entity.toLowerCase()}.list`,
      )
      const page = (payload.QueryResponse?.[transactionEntities[entity]?.responseKey ?? entity] ??
        []) as Array<Record<string, any>>
      rows.push(...page)

      if (page.length < pageSize || (params.limit !== undefined && rows.length >= params.limit)) {
        break
      }

      startPosition += page.length
    }

    return params.limit === undefined ? rows : rows.slice(0, params.limit)
  }

  /** Reads a complete General Ledger, also when QuickBooks cuts it off. */
  generalLedger(
    dates: ReportDates,
    params: Record<string, string | undefined>,
    operation: string,
  ): Promise<Record<string, any>> {
    return readGeneralLedger(
      (range) => this.report('GeneralLedger', { ...params, ...range }, operation),
      dates,
    )
  }

  report(
    name: string,
    params: Record<string, string | undefined>,
    operation: string,
  ): Promise<Record<string, any>> {
    const query = new URLSearchParams()

    for (const [key, value] of Object.entries(params)) {
      if (value) {
        query.set(key, value)
      }
    }

    query.set('minorversion', this.#client.minorVersion)
    return this.#client.request<Record<string, any>>(
      `${this.#client.companyPath(`reports/${name}`)}?${query}`,
      {},
      operation,
    )
  }
}

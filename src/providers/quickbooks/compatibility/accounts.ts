// SPDX-License-Identifier: Apache-2.0

import { ProviderApiError } from '../../../core/index.js'
import { escapeQueryValue, includeInactiveQuery, notFound } from './helpers.js'
import { mapAccount, mapCategory } from './qbo-mapper/index.js'
import type { QuickBooksReader } from './reader.js'
import type {
  AccountingAccount,
  AccountingCategory,
  AccountQueryParams,
  CategoryQueryParams,
} from './types.js'

/** Accounts, classes, and departments. */
export class AccountOperations {
  readonly #reader: QuickBooksReader

  constructor(reader: QuickBooksReader) {
    this.#reader = reader
  }

  async listAccounts(params: AccountQueryParams = {}): Promise<AccountingAccount[]> {
    const accounts = await this.#reader.query('Account', {
      ...params,
      query: includeInactiveQuery(params.query),
    })

    return accounts.map(mapAccount).sort((left, right) => {
      const field = params.sort === 'name' ? 'name' : 'updatedAt'
      const leftValue = left[field]
      const rightValue = right[field]
      const result =
        leftValue instanceof Date && rightValue instanceof Date
          ? leftValue.getTime() - rightValue.getTime()
          : String(leftValue ?? '').localeCompare(String(rightValue ?? ''))
      return params.order === 'asc' ? result : -result
    })
  }

  async getAccount(id: string): Promise<AccountingAccount> {
    const [account] = await this.#reader.query('Account', {
      query: `Id = '${escapeQueryValue(id)}'`,
    })

    if (!account) {
      throw notFound('Account not found.', 'accounts.get')
    }

    return mapAccount(account)
  }

  async listCategories(params: CategoryQueryParams = {}): Promise<AccountingCategory[]> {
    const queryParams: AccountQueryParams = {
      query: includeInactiveQuery(params.query),
      ...(params.updatedGte === undefined ? {} : { updatedGte: params.updatedGte }),
    }
    const results = await Promise.allSettled([
      this.#reader.query('Class', queryParams),
      this.#reader.query('Department', queryParams),
    ])
    // A plan without classes or departments rejects that query for good, so the
    // other kind is still returned. A temporary failure must not look like an
    // empty list.
    for (const result of results) {
      if (result.status === 'rejected' && !isPermanentRejection(result.reason)) {
        throw result.reason
      }
    }

    const filtered = results
      .flatMap((result, index) =>
        result.status === 'fulfilled'
          ? result.value.map((row) => mapCategory(row, index === 0 ? 'CLASS' : 'DEPARTMENT'))
          : [],
      )
      .filter((category) => !params.parentId || category.parentId === params.parentId)
    const offset = params.offset ?? 0
    return filtered.slice(offset, offset + (params.limit ?? filtered.length))
  }

  async getCategory(id: string): Promise<AccountingCategory> {
    const categories = await this.listCategories({
      query: `Id = '${escapeQueryValue(id)}'`,
    })
    const category = categories[0]

    if (!category) {
      throw notFound('Category not found.', 'categories.get')
    }

    return category
  }
}

function isPermanentRejection(error: unknown): boolean {
  return error instanceof ProviderApiError && error.status === 400
}

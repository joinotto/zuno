// SPDX-License-Identifier: Apache-2.0

import { ValidationError } from '../../../core/index.js'
import { POSTING_COLUMNS } from './general-ledger.js'
import {
  escapeQueryValue,
  formatDate,
  includeInactiveQuery,
  notFound,
  previousDate,
  reportDates,
} from './helpers.js'
import type { ReportDates } from './helpers.js'
import { mapNativeTransaction, mapTransactionReport } from './qbo-mapper/index.js'
import { transactionEntities } from './qbo-mapper/native-transaction.js'
import { decodeTransactionLegId } from './qbo-mapper/transaction-id.js'
import type { QuickBooksReader, QuickBooksRequester } from './reader.js'
import type { AccountingTransaction, AccountQueryParams, TransactionQueryParams } from './types.js'

const ENTITY_NAMES = Object.keys(transactionEntities)
const DELETABLE_ENTITY_NAMES = ENTITY_NAMES.filter(
  (name) => transactionEntities[name]?.reportsDeletions !== false,
)
const LEDGER_COLUMNS = `tx_date,name,memo,split_acc,${POSTING_COLUMNS}`

export interface QuickBooksAccountingLogger {
  error?: (context: unknown, message: string) => void
  info?: (context: unknown, message: string) => void
}

/** Transactions from native entities and the General Ledger. */
export class TransactionOperations {
  readonly #client: QuickBooksRequester
  readonly #reader: QuickBooksReader
  readonly #logger: QuickBooksAccountingLogger
  readonly #concurrency: number

  constructor(
    client: QuickBooksRequester,
    reader: QuickBooksReader,
    logger: QuickBooksAccountingLogger,
    concurrency: number,
  ) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new ValidationError('The transaction query concurrency must be 1 or more.', {
        operation: 'accounting.create',
        provider: 'quickbooks',
      })
    }

    this.#client = client
    this.#reader = reader
    this.#logger = logger
    this.#concurrency = concurrency
  }

  async listTransactions(params: TransactionQueryParams = {}): Promise<AccountingTransaction[]> {
    const query = [
      params.startGte
        ? `TxnDate >= '${escapeQueryValue(params.startGte.slice(0, 10))}'`
        : undefined,
      params.endLt ? `TxnDate < '${escapeQueryValue(params.endLt.slice(0, 10))}'` : undefined,
      params.query,
    ]
      .filter(Boolean)
      .join(' AND ')
    const queryParams: AccountQueryParams = {
      ...(query ? { query } : {}),
      ...(params.updatedGte === undefined ? {} : { updatedGte: params.updatedGte }),
    }
    const { accounts, transactions } = await this.#listNativeTransactions(queryParams)
    return this.#completeTransactions(
      transactions,
      accounts,
      transactionReportDates(params),
      params,
    )
  }

  async getTransaction(id: string): Promise<AccountingTransaction> {
    const nativeId = decodeTransactionLegId(id)

    if (!nativeId) {
      throw notFound('Transaction not found.', 'transactions.get')
    }

    const native = await this.#listNativeTransactions({
      query: `Id = '${escapeQueryValue(nativeId)}'`,
    })
    // A transaction that only the ledger has gives no date to search.
    const day = native.transactions[0]?.transactionAt
    const transactions = await this.#completeTransactions(
      native.transactions,
      native.accounts,
      day
        ? { end_date: formatDate(day), start_date: formatDate(day) }
        : reportDates({}, 'transactions.get'),
      {},
    )
    const transaction = transactions.find((item) => item.id === id)

    if (!transaction) {
      throw notFound('Transaction not found.', 'transactions.get')
    }

    return transaction
  }

  async listDeletedTransactionIds(changedSince: string): Promise<string[]> {
    const query = new URLSearchParams({
      changedSince,
      entities: DELETABLE_ENTITY_NAMES.join(','),
      minorversion: this.#client.minorVersion,
    })
    const payload = await this.#client.request<Record<string, unknown>>(
      `${this.#client.companyPath('cdc')}?${query}`,
      { headers: { 'Content-Type': 'text/plain' } },
      'transactions.deleted',
    )
    return [...collectDeletedTransactionIds(payload)]
  }

  async #listNativeTransactions(queryParams: AccountQueryParams): Promise<{
    accounts: Array<Record<string, any>>
    transactions: AccountingTransaction[]
  }> {
    // Old transactions can use items and accounts that are now inactive.
    const [items, accounts] = await Promise.all([
      this.#reader.query('Item', { query: includeInactiveQuery() }),
      this.#reader.query('Account', { query: includeInactiveQuery() }),
    ])
    const entityRows: Array<Array<Record<string, any>>> = []

    for (let index = 0; index < ENTITY_NAMES.length; index += this.#concurrency) {
      const entities = ENTITY_NAMES.slice(index, index + this.#concurrency)
      const rows = await Promise.all(
        entities.map(async (entity) => {
          try {
            return await this.#reader.query(entity, queryParams)
          } catch (error) {
            this.#logger.error?.({ entity, error }, 'QuickBooks transaction entity query failed.')
            throw error
          }
        }),
      )
      entityRows.push(...rows)
    }

    const itemAccounts = new Map(
      items.map((item) => [
        String(item.Id),
        {
          ...(item.ExpenseAccountRef?.value
            ? { expenseAccountId: String(item.ExpenseAccountRef.value) }
            : {}),
          ...(item.IncomeAccountRef?.value
            ? { incomeAccountId: String(item.IncomeAccountRef.value) }
            : {}),
        },
      ]),
    )
    const transactions = entityRows.flatMap((rows, index) =>
      rows.flatMap((transaction) =>
        mapNativeTransaction(ENTITY_NAMES[index] ?? '', transaction, itemAccounts),
      ),
    )
    this.#logger.info?.(
      Object.fromEntries(
        ENTITY_NAMES.map((entity, index) => [entity, entityRows[index]?.length ?? 0]),
      ),
      'QuickBooks native transactions read.',
    )
    return { accounts, transactions }
  }

  /** Adds General Ledger types and missing transactions, then filters and sorts. */
  async #completeTransactions(
    transactions: AccountingTransaction[],
    accounts: Array<Record<string, any>>,
    dates: ReportDates,
    params: TransactionQueryParams,
  ): Promise<AccountingTransaction[]> {
    // Accrual keeps each transaction on its own date and includes unpaid ones.
    // Without it, QuickBooks uses the preferred basis of the company.
    const generalLedger = await this.#reader.generalLedger(
      dates,
      { accounting_method: 'Accrual', columns: LEDGER_COLUMNS },
      'transactions.generalLedger',
    )
    // The last entry wins: an active account before an inactive one, and a full
    // name before a short name that several subaccounts can share.
    const activeLast = [...accounts].sort(
      (left, right) => Number(left.Active !== false) - Number(right.Active !== false),
    )
    const accountIdsByName = new Map(
      ['Name', 'FullyQualifiedName'].flatMap((key) =>
        activeLast
          .filter((account) => account[key])
          .map((account): [string, string] => [String(account[key]), String(account.Id)]),
      ),
    )
    const accountTypesById = new Map(
      accounts.map((account) => [String(account.Id), String(account.AccountType ?? '')]),
    )
    const reportTransactions = mapTransactionReport(
      generalLedger,
      accountIdsByName,
      accountTypesById,
    )
    const reportTypes = new Map(
      reportTransactions.flatMap((transaction) => {
        const id = decodeTransactionLegId(transaction.id)
        return id && transaction.type ? [[id, transaction.type]] : []
      }),
    )

    for (const transaction of transactions) {
      const id = decodeTransactionLegId(transaction.id)
      const reportType = id ? reportTypes.get(id) : undefined

      if (reportType) {
        transaction.type = reportType
      }
    }

    const nativeIds = new Set(
      transactions.map(({ id }) => decodeTransactionLegId(id)).filter(Boolean),
    )
    const reportFallback = [
      ...new Map(
        reportTransactions
          .filter((transaction) => {
            const id = decodeTransactionLegId(transaction.id)
            return id ? !nativeIds.has(id) : false
          })
          .map((transaction) => [transaction.id, transaction]),
      ).values(),
    ]
    transactions.push(...reportFallback)

    const filteredTransactions = transactions.filter(
      (transaction) =>
        (!params.contactId ||
          transaction.contacts?.some((contact) => contact.id === params.contactId)) &&
        (!params.accountId ||
          transaction.accountId === params.accountId ||
          transaction.splitAccountId === params.accountId ||
          transaction.lineitems?.some((line) => line.accountId === params.accountId)),
    )
    filteredTransactions.sort((left, right) => {
      const result =
        params.sort === 'id'
          ? (decodeTransactionLegId(left.id) ?? '').localeCompare(
              decodeTransactionLegId(right.id) ?? '',
              undefined,
              { numeric: true },
            )
          : params.sort === 'created_at'
            ? (left.createdAt?.getTime() ?? 0) - (right.createdAt?.getTime() ?? 0)
            : params.sort === 'updated_at'
              ? (left.updatedAt?.getTime() ?? 0) - (right.updatedAt?.getTime() ?? 0)
              : (left.transactionAt?.getTime() ?? 0) - (right.transactionAt?.getTime() ?? 0)
      return params.order === 'desc' ? -result : result
    })
    this.#logger.info?.(
      {
        mappedTransactions: filteredTransactions.length,
        reportFallbackTransactions: reportFallback.length,
      },
      'QuickBooks native transactions mapped.',
    )
    const offset = params.offset ?? 0
    const limit = params.limit ?? filteredTransactions.length
    return filteredTransactions.slice(offset, offset + limit)
  }
}

export function collectDeletedTransactionIds(
  value: unknown,
  result = new Set<string>(),
): Set<string> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectDeletedTransactionIds(item, result))
    return result
  }

  if (!value || typeof value !== 'object') {
    return result
  }

  const record = value as Record<string, unknown>

  if (
    String(record.status ?? record.Status ?? '').toLowerCase() === 'deleted' &&
    (record.Id || record.id)
  ) {
    result.add(String(record.Id ?? record.id))
  }

  Object.values(record).forEach((item) => collectDeletedTransactionIds(item, result))
  return result
}

function transactionReportDates(params: TransactionQueryParams) {
  const endDate = previousDate(params.endLt)
  const startDate = (params.startGte ?? params.updatedGte)?.slice(0, 10)

  return {
    ...(endDate === undefined ? {} : { end_date: endDate }),
    ...(startDate === undefined ? {} : { start_date: startDate }),
  }
}

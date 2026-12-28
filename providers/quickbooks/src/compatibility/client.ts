// SPDX-License-Identifier: Apache-2.0

import type { QuickBooksClient } from '../client.js'
import { AccountOperations } from './accounts.js'
import { ContactOperations } from './contacts.js'
import { QuickBooksReader } from './reader.js'
import { ReportOperations } from './reports.js'
import { TransactionOperations } from './transactions.js'
import type { QuickBooksAccountingLogger } from './transactions.js'
import type {
  AccountQueryParams,
  AccountingAccount,
  AccountingCategory,
  AccountingContact,
  AccountingMethod,
  AccountingTransaction,
  CategoryQueryParams,
  ContactQueryParams,
  GeneralLedgerQueryParams,
  ReportQueryParams,
  ReportSummarizeBy,
  TransactionQueryParams,
} from './types.js'

export { collectDeletedTransactionIds } from './transactions.js'
export type { QuickBooksAccountingLogger } from './transactions.js'

const DEFAULT_CONCURRENCY = 2

export interface QuickBooksAccountingClientOptions {
  logger?: QuickBooksAccountingLogger
  /**
   * Entities to request per page, by QuickBooks entity name. The default and the
   * QuickBooks maximum are 1,000. Use a smaller page for entities with many lines.
   */
  pageSizes?: Readonly<Record<string, number>>
  transactionQueryConcurrency?: number
}

/** One entry point for all accounting operations. Each group has its own class. */
export class QuickBooksAccountingClient {
  readonly #accounts: AccountOperations
  readonly #client: QuickBooksClient
  readonly #contacts: ContactOperations
  readonly #reports: ReportOperations
  readonly #transactions: TransactionOperations

  constructor(client: QuickBooksClient, options: QuickBooksAccountingClientOptions = {}) {
    const reader = new QuickBooksReader(client, options.pageSizes)
    this.#accounts = new AccountOperations(reader)
    this.#client = client
    this.#contacts = new ContactOperations(client, reader)
    this.#reports = new ReportOperations(reader)
    this.#transactions = new TransactionOperations(
      client,
      reader,
      options.logger ?? {},
      options.transactionQueryConcurrency ?? DEFAULT_CONCURRENCY,
    )
  }

  getCompanyInfo() {
    return this.#client.getCompanyInfo()
  }

  listAccounts(params: AccountQueryParams = {}): Promise<AccountingAccount[]> {
    return this.#accounts.listAccounts(params)
  }

  getAccount(id: string): Promise<AccountingAccount> {
    return this.#accounts.getAccount(id)
  }

  listContacts(params: ContactQueryParams = {}): Promise<AccountingContact[]> {
    return this.#contacts.listContacts(params)
  }

  getContact(id: string): Promise<AccountingContact> {
    return this.#contacts.getContact(id)
  }

  createContact(contact: AccountingContact): Promise<AccountingContact> {
    return this.#contacts.createContact(contact)
  }

  patchContact(id: string, contact: AccountingContact): Promise<AccountingContact> {
    return this.#contacts.patchContact(id, contact)
  }

  listCategories(params: CategoryQueryParams = {}): Promise<AccountingCategory[]> {
    return this.#accounts.listCategories(params)
  }

  getCategory(id: string): Promise<AccountingCategory> {
    return this.#accounts.getCategory(id)
  }

  listTransactions(params: TransactionQueryParams = {}): Promise<AccountingTransaction[]> {
    return this.#transactions.listTransactions(params)
  }

  getTransaction(id: string): Promise<AccountingTransaction> {
    return this.#transactions.getTransaction(id)
  }

  listDeletedTransactionIds(changedSince: string): Promise<string[]> {
    return this.#transactions.listDeletedTransactionIds(changedSince)
  }

  /** Returns the provider-native General Ledger report for the full date range. */
  getGeneralLedger(params: GeneralLedgerQueryParams = {}): Promise<Record<string, any>> {
    return this.#reports.getGeneralLedger(params)
  }

  listProfitLoss(params: ReportQueryParams = {}) {
    return this.#reports.listReport('ProfitAndLoss', params)
  }

  listBalanceSheet(params: ReportQueryParams = {}) {
    return this.#reports.listReport('BalanceSheet', params)
  }

  listCashFlow(params: ReportQueryParams = {}) {
    return this.#reports.listReport('CashFlow', params)
  }

  listTrialBalance(params: ReportQueryParams = {}) {
    return this.#reports.listReport('TrialBalance', params)
  }

  getProfitLoss(id: string) {
    return this.#reports.getReport('ProfitAndLoss', id)
  }

  getBalanceSheet(id: string) {
    return this.#reports.getReport('BalanceSheet', id)
  }

  getCashFlow(id: string) {
    return this.#reports.getReport('CashFlow', id)
  }

  listGroupedProfitLoss(
    startGte: string,
    endLt: string,
    groupBy: ReportSummarizeBy,
    accountingMethod?: AccountingMethod,
  ) {
    return this.#reports.listGroupedReport(
      'ProfitAndLoss',
      startGte,
      endLt,
      groupBy,
      accountingMethod,
    )
  }

  listGroupedBalanceSheet(
    startGte: string,
    endLt: string,
    groupBy: ReportSummarizeBy,
    accountingMethod?: AccountingMethod,
  ) {
    return this.#reports.listGroupedReport(
      'BalanceSheet',
      startGte,
      endLt,
      groupBy,
      accountingMethod,
    )
  }

  listGroupedCashFlow(
    startGte: string,
    endLt: string,
    groupBy: ReportSummarizeBy,
    accountingMethod?: AccountingMethod,
  ) {
    return this.#reports.listGroupedReport('CashFlow', startGte, endLt, groupBy, accountingMethod)
  }
}

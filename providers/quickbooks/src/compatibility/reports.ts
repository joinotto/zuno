// SPDX-License-Identifier: Apache-2.0

import { ValidationError } from '@ottoai/zuno'
import { notFound, previousDate, reportDates, shiftDate } from './helpers.js'
import { mapGeneralLedgerTransactionIdsByAccount, mapReport } from './qbo-mapper/index.js'
import type { QuickBooksReader } from './reader.js'
import type {
  AccountingReport,
  GeneralLedgerQueryParams,
  ReportQueryParams,
  ReportSummarizeBy,
} from './types.js'

// The debit and credit columns give the direction of each ledger row.
const ledgerColumns = 'txn_type,doc_num,subt_nat_amount,debt_amt,credit_amt'

/** Financial reports. */
export class ReportOperations {
  readonly #reader: QuickBooksReader

  constructor(reader: QuickBooksReader) {
    this.#reader = reader
  }

  /** Returns the provider-native General Ledger report for the full date range. */
  async getGeneralLedger(params: GeneralLedgerQueryParams = {}): Promise<Record<string, any>> {
    return this.#reader.generalLedger(
      reportDates(params, 'reports.generalLedger'),
      {
        accounting_method: params.accountingMethod,
        columns: params.columns?.join(','),
      },
      'reports.generalLedger',
    )
  }

  /** A report ID contains the report name and its period, so both are read again. */
  async getReport(name: string, id: string): Promise<AccountingReport> {
    const [reportName, start = '', end = ''] = id.split(':')
    const isPeriod = [start, end].every((date) => /^\d{4}-\d{2}-\d{2}$/u.test(date))
    const reports =
      reportName === name
        ? await this.listReport(name, isPeriod ? { endLt: shiftDate(end, 1), startGte: start } : {})
        : []
    const report = reports.find((candidate) => candidate.id === id)

    if (!report) {
      throw notFound('Report not found.', 'reports.get')
    }

    return report
  }

  async listGroupedReport(
    name: string,
    startGte: string,
    endLt: string,
    groupBy: ReportSummarizeBy,
    accountingMethod?: 'Accrual' | 'Cash',
  ): Promise<Record<string, any>> {
    const startDate = startGte.slice(0, 10)
    const endDate = previousDate(endLt)

    if (!endDate || endDate < startDate) {
      throw new ValidationError('endLt must be after startGte.', {
        operation: `reports.${name}.grouped`,
        provider: 'quickbooks',
      })
    }

    return this.#reader.report(
      name,
      {
        accounting_method: accountingMethod,
        end_date: endDate,
        start_date: startDate,
        summarize_column_by: {
          month: 'Month',
          quarter: 'Quarter',
          total: 'Total',
          year: 'Year',
        }[groupBy],
      },
      `reports.${name}.grouped`,
    )
  }

  async listReport(name: string, params: ReportQueryParams): Promise<AccountingReport[]> {
    const dates = reportDates(params, `reports.${name}`)
    const [report, generalLedger] = await Promise.all([
      this.#reader.report(name, dates, `reports.${name}`),
      params.includeTransactionIds && (name === 'ProfitAndLoss' || name === 'CashFlow')
        ? this.#reader.generalLedger(dates, { columns: ledgerColumns }, 'reports.generalLedger')
        : Promise.resolve(undefined),
    ])
    const transactionIdsByAccount = generalLedger
      ? mapGeneralLedgerTransactionIdsByAccount(generalLedger)
      : undefined

    return [mapReport(name, report, transactionIdsByAccount)].slice(
      params.offset ?? 0,
      (params.offset ?? 0) + (params.limit ?? 1),
    )
  }
}

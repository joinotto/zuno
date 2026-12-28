// SPDX-License-Identifier: Apache-2.0

import type { AccountingTransaction } from '../types.js'
import { encodeContactId } from './contact.js'
import { columnKey } from './report.js'
import { encodeTransactionLegId } from './transaction-id.js'
import { date } from './values.js'

/** Transaction types that always name a customer in a report. */
const CUSTOMER_TRANSACTION_TYPES = new Set([
  'Credit Memo',
  'Invoice',
  'Payment',
  'Refund',
  'Refund Receipt',
  'Sales Receipt',
  'Statement Charge',
])

function transactionReportRows(report: Record<string, any>): Array<Record<string, any>> {
  const rows: Array<Record<string, any>> = []
  const collect = (
    items: Array<Record<string, any>> = [],
    sectionAccount?: Record<string, any>,
  ): void => {
    for (const item of items) {
      const currentSectionAccount =
        item.Header?.ColData?.[0]?.id || item.Header?.ColData?.[0]?.value
          ? item.Header.ColData[0]
          : sectionAccount

      if (item.ColData) {
        rows.push({ ...item, sectionAccount: currentSectionAccount })
      }

      if (item.Rows?.Row) {
        collect(item.Rows.Row, currentSectionAccount)
      }
    }
  }

  collect(report.Rows?.Row)
  return rows
}

function transactionReportValues(
  columns: Array<Record<string, any>>,
  row: Record<string, any>,
): Record<string, Record<string, any> | undefined> {
  const values: Record<string, Record<string, any> | undefined> = {}

  columns.forEach((column, index) => {
    const cell = row.ColData[index]

    if (column.ColTitle) {
      values[column.ColTitle] = cell
    }

    for (const key of [column.ColType, columnKey(column)]) {
      if (key && !values[key]) {
        values[key] = cell
      }
    }
  })

  return values
}

export function getTransactionReportDiagnostics(report: Record<string, any>): {
  columns: Array<{ title: unknown; type: unknown }>
  rawRows: number
  skipped: { account: number; amount: number; splitAccount: number; transactionId: number }
} {
  const columns = report.Columns?.Column ?? []
  const rows = transactionReportRows(report)
  const skipped = { account: 0, amount: 0, splitAccount: 0, transactionId: 0 }

  for (const row of rows) {
    const values = transactionReportValues(columns, row)
    const value = (...keys: string[]) =>
      keys.map((key) => values[key]).find((candidate) => candidate !== undefined)
    const transactionId =
      value('Num', 'doc_num')?.id ?? value('Transaction Type', 'txn_type')?.id ?? row.id
    const amount = Number(value('Amount', 'subt_nat_amount', 'amount')?.value ?? 0)
    const account = value('Account', 'account_name') ?? row.sectionAccount
    const split = value('Split', 'split_acc')

    if (!transactionId) {
      skipped.transactionId += 1
    }
    if (!amount) {
      skipped.amount += 1
    }
    if (!account?.id && !account?.value) {
      skipped.account += 1
    }
    if (!split?.id && !split?.value) {
      skipped.splitAccount += 1
    }
  }

  return {
    columns: columns.map((column: Record<string, any>) => ({
      title: column.ColTitle,
      type: column.ColType,
    })),
    rawRows: rows.length,
    skipped,
  }
}

interface ReportEntry {
  /** Empty when the report names no known account. */
  accountId: string
  amount: number
  contact: Record<string, any> | undefined
  memo: Record<string, any> | undefined
  /** Debit minus credit. Zero when the report has no debit and credit columns. */
  netDebit: number
  number: Record<string, any> | undefined
  raw: Record<string, unknown>
  /** Empty when the report names no known account. */
  splitAccountId: string
  transactionDate: Record<string, any> | undefined
  transactionId: string
  type: string
}

function readReportEntry(
  columns: Array<Record<string, any>>,
  row: Record<string, any>,
  accountIdsByName: Map<string, string>,
): ReportEntry {
  const values = transactionReportValues(columns, row)
  const value = (...keys: string[]) =>
    keys.map((key) => values[key]).find((candidate) => candidate !== undefined)
  const number = value('Num', 'doc_num')
  const transactionType = value('Transaction Type', 'txn_type')
  const account = value('Account', 'account_name') ?? row.sectionAccount
  const split = value('Split', 'split_acc')
  // A positive net amount debits the account of the row.
  const netDebit =
    Number(value('debt_amt', 'Debit')?.value ?? 0) -
    Number(value('credit_amt', 'Credit')?.value ?? 0)

  return {
    accountId: String(account?.id ?? accountIdsByName.get(String(account?.value ?? '')) ?? ''),
    amount: netDebit || Number(value('Amount', 'subt_nat_amount', 'amount')?.value ?? 0),
    contact: value('Name', 'name'),
    memo: value('Memo/Description', 'Memo', 'memo'),
    netDebit,
    number,
    raw: { columns: values, reportRow: row },
    splitAccountId: String(split?.id ?? accountIdsByName.get(String(split?.value ?? '')) ?? ''),
    transactionDate: value('Date', 'tx_date'),
    transactionId: String(number?.id ?? transactionType?.id ?? row.id ?? ''),
    type: String(transactionType?.value ?? ''),
  }
}

/**
 * Finds the main accounts of a transaction that names no split account.
 * QuickBooks shows `-Split-` on every row of some types, such as a sales tax
 * payment. The bank or credit card row has the transaction total. Without one,
 * the largest row is the main row.
 */
function resolveSplitEntry(
  entries: ReportEntry[],
  accountTypesById: Map<string, string>,
): ReportEntry | undefined {
  const largestFirst = entries
    .filter((entry) => entry.accountId && entry.netDebit)
    .sort((left, right) => Math.abs(right.netDebit) - Math.abs(left.netDebit))
  const main =
    largestFirst.find((entry) =>
      ['Bank', 'Credit Card'].includes(accountTypesById.get(entry.accountId) ?? ''),
    ) ?? largestFirst[0]
  const other = largestFirst.find((entry) => main && entry.netDebit * main.netDebit < 0)

  return main && other && { ...main, splitAccountId: other.accountId }
}

export function mapTransactionReport(
  report: Record<string, any>,
  accountIdsByName: Map<string, string>,
  accountTypesById: Map<string, string> = new Map(),
): AccountingTransaction[] {
  const columns = report.Columns?.Column ?? []
  const entriesById = new Map<string, ReportEntry[]>()
  const result: AccountingTransaction[] = []

  for (const row of transactionReportRows(report)) {
    const entry = readReportEntry(columns, row, accountIdsByName)

    if (entry.transactionId && entry.amount) {
      const entries = entriesById.get(entry.transactionId) ?? []
      entries.push(entry)
      entriesById.set(entry.transactionId, entries)
    }
  }

  const mappedEntries = [...entriesById.values()].flatMap((entries) => {
    const complete = entries.filter((entry) => entry.accountId && entry.splitAccountId)
    return complete.length ? complete : (resolveSplitEntry(entries, accountTypesById) ?? [])
  })

  for (const entry of mappedEntries) {
    const {
      accountId,
      amount,
      contact,
      memo,
      netDebit,
      number,
      raw,
      splitAccountId,
      transactionDate,
      transactionId,
      type,
    } = entry
    const absoluteAmount = Math.abs(amount)
    const accountType = accountTypesById.get(accountId)
    const splitAccountType = accountTypesById.get(splitAccountId)
    const creditCardPaymentOrientation =
      type === 'Credit Card Payment' && accountType === 'Bank' && splitAccountType === 'Credit Card'
        ? [accountId, splitAccountId]
        : type === 'Credit Card Payment' &&
            accountType === 'Credit Card' &&
            splitAccountType === 'Bank'
          ? [splitAccountId, accountId]
          : undefined
    const reportOrientation = {
      Deposit: [splitAccountId, accountId],
      Expense: [accountId, splitAccountId],
      'Credit Card Credit': [splitAccountId, accountId],
    }[type]
    // The amount column is signed for the account type, so it does not give the
    // direction. Use it only when the report has no debit and credit columns.
    const rowOrientation = netDebit
      ? netDebit > 0
        ? [splitAccountId, accountId]
        : [accountId, splitAccountId]
      : undefined
    const creditAccountId =
      rowOrientation?.[0] ??
      creditCardPaymentOrientation?.[0] ??
      reportOrientation?.[0] ??
      (amount < 0 ? accountId : splitAccountId)
    const debitAccountId =
      rowOrientation?.[1] ??
      creditCardPaymentOrientation?.[1] ??
      reportOrientation?.[1] ??
      (amount < 0 ? splitAccountId : accountId)
    const customerTransaction = CUSTOMER_TRANSACTION_TYPES.has(type)
    const shared = {
      contacts: contact?.id
        ? [
            {
              id: encodeContactId(
                customerTransaction ? 'CUSTOMER' : 'SUPPLIER',
                String(contact.id),
              ),
              ...(customerTransaction ? { isCustomer: true } : { isSupplier: true }),
            },
          ]
        : [],
      memo: memo?.value,
      reference: number?.value || undefined,
      raw,
      status: 'POSTED' as const,
      totalAmount: absoluteAmount,
      transactionAt: date(transactionDate?.value),
      type,
    }

    result.push(
      {
        ...shared,
        accountId: creditAccountId,
        id: encodeTransactionLegId('credit', transactionId, -absoluteAmount),
        splitAccountId: debitAccountId,
        totalAmount: -absoluteAmount,
      } as AccountingTransaction,
      {
        ...shared,
        accountId: debitAccountId,
        id: encodeTransactionLegId('debit', transactionId, absoluteAmount),
        lineitems: [
          {
            accountId: debitAccountId,
            id: transactionId,
            totalAmount: absoluteAmount,
          },
        ],
        splitAccountId: creditAccountId,
      } as AccountingTransaction,
    )
  }

  return result
}

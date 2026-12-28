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

export function mapTransactionReport(
  report: Record<string, any>,
  accountIdsByName: Map<string, string>,
  accountTypesById: Map<string, string> = new Map(),
): AccountingTransaction[] {
  const columns = report.Columns?.Column ?? []
  const rows = transactionReportRows(report)
  const result: AccountingTransaction[] = []

  for (const row of rows) {
    const values = transactionReportValues(columns, row)
    const value = (...keys: string[]) =>
      keys.map((key) => values[key]).find((candidate) => candidate !== undefined)
    const number = value('Num', 'doc_num')
    const transactionType = value('Transaction Type', 'txn_type')
    const amountValue = value('Amount', 'subt_nat_amount', 'amount')
    const account = value('Account', 'account_name') ?? row.sectionAccount
    const split = value('Split', 'split_acc')
    const memo = value('Memo/Description', 'Memo', 'memo')
    const contact = value('Name', 'name')
    const transactionDate = value('Date', 'tx_date')
    const transactionId = String(number?.id ?? transactionType?.id ?? row.id ?? '')
    // A positive net amount debits the account of the row.
    const netDebit =
      Number(value('debt_amt', 'Debit')?.value ?? 0) -
      Number(value('credit_amt', 'Credit')?.value ?? 0)
    const amount = netDebit || Number(amountValue?.value ?? 0)
    const accountName = String(account?.value ?? '')
    const splitName = String(split?.value ?? '')
    const accountId = account?.id ?? accountIdsByName.get(accountName)
    const splitAccountId = split?.id ?? accountIdsByName.get(splitName)

    if (!transactionId || !accountId || !splitAccountId || !amount) {
      continue
    }

    const absoluteAmount = Math.abs(amount)
    const type = String(transactionType?.value ?? '')
    const accountType = accountTypesById.get(String(accountId))
    const splitAccountType = accountTypesById.get(String(splitAccountId))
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
      raw: { columns: values, reportRow: row },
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

// SPDX-License-Identifier: Apache-2.0

import type { AccountingTransaction } from '../types.js'
import { encodeContactId } from './contact.js'
import { date, refId } from './values.js'
import { encodeTransactionLegId } from './transaction-id.js'

type ItemAccounts = Map<string, { expenseAccountId?: string; incomeAccountId?: string }>
type Lines = NonNullable<AccountingTransaction['lineitems']>

interface NativeTransaction {
  expenseAccountId: string | undefined
  expenseLines: Lines
  incomeAccountId: string | undefined
  incomeLines: Lines
  itemAccounts: ItemAccounts
  transaction: Record<string, any>
  type: string
}

interface TransactionEntity {
  map: (source: NativeTransaction) => AccountingTransaction[]
  /** Set to `false` when change data capture does not support the entity. */
  reportsDeletions?: boolean
  /** The name in a query response, when it is not the entity name. */
  responseKey?: string
}

/** Every supported transaction entity. Add an entry to support another one. */
export const transactionEntities: Readonly<Record<string, TransactionEntity>> = {
  Purchase: {
    map({ expenseAccountId, expenseLines, transaction }) {
      const isCredit = transaction.Credit === true

      return nativeLegs({
        creditAccountId: isCredit ? expenseAccountId : refId(transaction.AccountRef),
        debitAccountId: isCredit ? refId(transaction.AccountRef) : expenseAccountId,
        lines: expenseLines,
        transaction,
        type: isCredit ? 'Credit Card Credit' : 'Expense',
      })
    },
  },
  Deposit: {
    map({ incomeAccountId, incomeLines, transaction, type }) {
      return nativeLegs({
        creditAccountId: incomeAccountId,
        debitAccountId: refId(transaction.DepositToAccountRef),
        lines: incomeLines,
        transaction,
        type,
      })
    },
  },
  Transfer: {
    map({ transaction, type }) {
      return nativeLegs({
        creditAccountId: refId(transaction.FromAccountRef),
        debitAccountId: refId(transaction.ToAccountRef),
        transaction,
        type,
      })
    },
  },
  CreditCardPayment: {
    responseKey: 'CreditCardPaymentTxn',
    reportsDeletions: false,
    map({ transaction }) {
      return nativeLegs({
        creditAccountId: refId(transaction.BankAccountRef),
        debitAccountId: refId(transaction.CreditCardAccountRef),
        transaction,
        type: 'Credit Card Payment',
      })
    },
  },
  Payment: {
    map({ transaction, type }) {
      return nativeLegs({
        creditAccountId: refId(transaction.ARAccountRef),
        debitAccountId: refId(transaction.DepositToAccountRef),
        transaction,
        type,
      })
    },
  },
  Bill: {
    map({ expenseAccountId, expenseLines, transaction, type }) {
      return nativeLegs({
        creditAccountId: refId(transaction.APAccountRef),
        debitAccountId: expenseAccountId,
        lines: expenseLines,
        transaction,
        type,
      })
    },
  },
  BillPayment: {
    map({ transaction }) {
      return nativeLegs({
        creditAccountId:
          refId(transaction.CheckPayment?.BankAccountRef) ??
          refId(transaction.CreditCardPayment?.CCAccountRef),
        debitAccountId: refId(transaction.APAccountRef),
        transaction,
        type: transaction.CheckPayment ? 'Bill Payment (Check)' : 'Bill Payment (Credit Card)',
      })
    },
  },
  Invoice: {
    map({ incomeAccountId, incomeLines, transaction, type }) {
      return nativeLegs({
        creditAccountId: incomeAccountId,
        debitAccountId: refId(transaction.ARAccountRef),
        lines: incomeLines,
        transaction,
        type,
      })
    },
  },
  SalesReceipt: {
    map({ incomeAccountId, incomeLines, transaction }) {
      return nativeLegs({
        creditAccountId: incomeAccountId,
        debitAccountId: refId(transaction.DepositToAccountRef),
        lines: incomeLines,
        transaction,
        type: 'Sales Receipt',
      })
    },
  },
  RefundReceipt: {
    map({ incomeAccountId, incomeLines, transaction }) {
      return nativeLegs({
        creditAccountId: refId(transaction.DepositToAccountRef),
        debitAccountId: incomeAccountId,
        lines: incomeLines,
        transaction,
        type: 'Refund Receipt',
      })
    },
  },
  VendorCredit: {
    map({ expenseAccountId, expenseLines, transaction }) {
      return nativeLegs({
        creditAccountId: expenseAccountId,
        debitAccountId: refId(transaction.APAccountRef),
        lines: expenseLines,
        transaction,
        type: 'Vendor Credit',
      })
    },
  },
  CreditMemo: {
    map({ incomeAccountId, incomeLines, transaction }) {
      return nativeLegs({
        creditAccountId: refId(transaction.ARAccountRef),
        debitAccountId: incomeAccountId,
        lines: incomeLines,
        transaction,
        type: 'Credit Memo',
      })
    },
  },
  JournalEntry: {
    map({ itemAccounts, transaction }) {
      const creditLines = (transaction.Line ?? []).filter(
        (line: Record<string, any>) => line.JournalEntryLineDetail?.PostingType === 'Credit',
      )
      const debitLines = (transaction.Line ?? []).filter(
        (line: Record<string, any>) => line.JournalEntryLineDetail?.PostingType === 'Debit',
      )
      const creditLine = creditLines.at(-1)
      const debitLine = debitLines.at(-1)
      const debitAccountId = nativeLineAccountId(debitLine ?? {}, itemAccounts, 'expense')

      return nativeLegs({
        amount: Math.abs(Number(creditLine?.Amount ?? 0)),
        creditAccountId: nativeLineAccountId(creditLine ?? {}, itemAccounts, 'income'),
        debitAccountId,
        memo: debitLine?.Description ?? creditLine?.Description ?? transaction.PrivateNote,
        transaction,
        type: 'Journal Entry',
      })
    },
  },
}

export function mapNativeTransaction(
  type: string,
  transaction: Record<string, any>,
  itemAccounts: ItemAccounts = new Map(),
): AccountingTransaction[] {
  const expenseLines = nativeLines(transaction, itemAccounts, 'expense')
  const incomeLines = nativeLines(transaction, itemAccounts, 'income')

  return (
    transactionEntities[type]?.map({
      expenseAccountId: expenseLines[0]?.accountId,
      expenseLines,
      incomeAccountId: incomeLines[0]?.accountId,
      incomeLines,
      itemAccounts,
      transaction,
      type,
    }) ?? []
  )
}

function nativeContacts(
  transaction: Record<string, any>,
): NonNullable<AccountingTransaction['contacts']> {
  const lineEntity = (transaction.Line ?? [])
    .map((line: Record<string, any>) => line.DepositLineDetail?.Entity)
    .find(Boolean)
  // QuickBooks uses `EntityRef` for vendors, customers, and employees.
  const entity = transaction.EntityRef
  const entityType = String(entity?.type ?? 'VENDOR').toUpperCase()
  const customerId =
    refId(transaction.CustomerRef) ??
    (entityType === 'CUSTOMER' ? refId(entity) : undefined) ??
    (String(lineEntity?.type ?? '').toUpperCase() === 'CUSTOMER' ? refId(lineEntity) : undefined)
  const vendorId =
    refId(transaction.VendorRef) ??
    (entityType === 'VENDOR' ? refId(entity) : undefined) ??
    (String(lineEntity?.type ?? '').toUpperCase() === 'VENDOR' ? refId(lineEntity) : undefined)

  return [
    ...(customerId ? [{ id: encodeContactId('CUSTOMER', customerId), isCustomer: true }] : []),
    ...(vendorId ? [{ id: encodeContactId('SUPPLIER', vendorId), isSupplier: true }] : []),
  ]
}

function nativeLineAccountId(
  line: Record<string, any>,
  itemAccounts: ItemAccounts,
  kind: 'expense' | 'income',
): string | undefined {
  const direct =
    refId(line.AccountBasedExpenseLineDetail?.AccountRef) ??
    refId(line.DepositLineDetail?.AccountRef) ??
    refId(line.JournalEntryLineDetail?.AccountRef)

  if (direct) {
    return direct
  }

  const itemId =
    refId(line.SalesItemLineDetail?.ItemRef) ?? refId(line.ItemBasedExpenseLineDetail?.ItemRef)
  const item = itemId ? itemAccounts.get(itemId) : undefined
  return kind === 'income' ? item?.incomeAccountId : item?.expenseAccountId
}

function nativeLines(
  transaction: Record<string, any>,
  itemAccounts: ItemAccounts,
  kind: 'expense' | 'income',
): NonNullable<AccountingTransaction['lineitems']> {
  return (transaction.Line ?? []).flatMap((line: Record<string, any>, index: number) => {
    const accountId = nativeLineAccountId(line, itemAccounts, kind)
    const amount = Math.abs(Number(line.Amount ?? 0))

    if (!accountId || !amount) {
      return []
    }

    return [
      {
        accountId,
        description: line.Description,
        id: String(line.Id ?? index + 1),
        totalAmount: amount,
      },
    ]
  })
}

function nativeLegs(input: {
  amount?: number | undefined
  creditAccountId?: string | undefined
  debitAccountId?: string | undefined
  lines?: AccountingTransaction['lineitems'] | undefined
  memo?: string | undefined
  transaction: Record<string, any>
  type: string
}): AccountingTransaction[] {
  const { transaction } = input
  const transactionId = String(transaction.Id ?? '')
  const amount = Math.abs(
    Number(
      input.amount ??
        transaction.TotalAmt ??
        transaction.Amount ??
        input.lines?.reduce((sum, line) => sum + Math.abs(Number(line.totalAmount ?? 0)), 0) ??
        0,
    ),
  )

  if (!transactionId || !input.creditAccountId || !input.debitAccountId || !amount) {
    return []
  }

  // Lines are complete only when they add up to the total. A tax or a discount
  // is not in them.
  const lines = input.lines ?? []
  const linesTotal = lines.reduce((sum, line) => sum + Number(line.totalAmount ?? 0), 0)
  const hasDebitLines =
    lines.length > 1 &&
    lines[0]?.accountId === input.debitAccountId &&
    Math.abs(linesTotal - amount) < 0.005
  const shared = {
    contacts: nativeContacts(transaction),
    createdAt: date(transaction.MetaData?.CreateTime),
    currency: transaction.CurrencyRef?.value,
    exchangeRate: transaction.ExchangeRate,
    memo:
      input.memo ??
      transaction.PrivateNote ??
      transaction.CustomerMemo?.value ??
      transaction.DocNumber,
    raw: transaction,
    reference: transaction.DocNumber,
    status: 'POSTED' as const,
    transactionAt: date(transaction.TxnDate),
    type: input.type,
    updatedAt: date(transaction.MetaData?.LastUpdatedTime),
  }

  return [
    {
      ...shared,
      accountId: input.creditAccountId,
      id: encodeTransactionLegId('credit', transactionId, -amount),
      splitAccountId: input.debitAccountId,
      totalAmount: -amount,
    },
    {
      ...shared,
      accountId: input.debitAccountId,
      id: encodeTransactionLegId('debit', transactionId, amount),
      lineitems: hasDebitLines
        ? lines
        : [
            {
              accountId: input.debitAccountId,
              id: transactionId,
              totalAmount: amount,
            },
          ],
      splitAccountId: input.creditAccountId,
      totalAmount: amount,
    },
  ] as AccountingTransaction[]
}

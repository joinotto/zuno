// SPDX-License-Identifier: Apache-2.0

import type { AccountingAccount, AccountingCategory } from '../types.js'
import { date } from './values.js'

export { contactToQuickBooks, decodeContactId, encodeContactId, mapContact } from './contact.js'
export { mapNativeTransaction } from './native-transaction.js'
export { mapGeneralLedgerTransactionIdsByAccount, mapReport } from './report.js'
export { getTransactionReportDiagnostics, mapTransactionReport } from './transaction-report.js'

const ACCOUNT_TYPE_MAP: Record<string, string> = {
  'Accounts Payable': 'ACCOUNTS_PAYABLE',
  'Accounts Receivable': 'ACCOUNTS_RECEIVABLE',
  Bank: 'BANK',
  'Cost of Goods Sold': 'EXPENSE',
  'Credit Card': 'CREDIT_CARD',
  'Current Liability': 'LIABILITY',
  Equity: 'EQUITY',
  Expense: 'EXPENSE',
  'Fixed Asset': 'FIXED_ASSET',
  Income: 'REVENUE',
  'Long Term Liability': 'LIABILITY',
  'Other Asset': 'FIXED_ASSET',
  'Other Current Asset': 'FIXED_ASSET',
  'Other Current Liability': 'LIABILITY',
  'Other Expense': 'EXPENSE',
  'Other Income': 'REVENUE',
}

const ACCOUNT_CLASSIFICATION_MAP: Record<string, string> = {
  ACCOUNTS_PAYABLE: 'liability',
  ACCOUNTS_RECEIVABLE: 'asset',
  BANK: 'asset',
  CREDIT_CARD: 'liability',
  EQUITY: 'equity',
  EXPENSE: 'expense',
  FIXED_ASSET: 'asset',
  LIABILITY: 'liability',
  OTHER: 'asset',
  REVENUE: 'revenue',
}

export function mapAccount(account: Record<string, any>): AccountingAccount {
  const type = ACCOUNT_TYPE_MAP[account.AccountType] ?? 'OTHER'
  const classification = ACCOUNT_CLASSIFICATION_MAP[type] ?? 'asset'

  return {
    balance: account.CurrentBalance,
    createdAt: date(account.MetaData?.CreateTime),
    currency: account.CurrencyRef?.value,
    customerDefinedCode: account.AcctNum,
    description: account.Description,
    id: String(account.Id),
    isPayable: type === 'ACCOUNTS_PAYABLE',
    name: account.Name,
    parentId: account.ParentRef?.value,
    raw: account,
    status: account.Active === false ? 'ARCHIVED' : 'ACTIVE',
    taxonomy: [
      {
        originalType: 'Classification',
        type: 'CLASSIFICATION',
        value:
          account.Classification ?? classification.replace(/^./u, (value) => value.toUpperCase()),
      },
      ...(account.AccountType
        ? [
            {
              originalType: 'AccountType',
              type: 'GROUP',
              value: String(account.AccountType),
            },
          ]
        : []),
      ...(account.AccountSubType
        ? [
            {
              originalType: 'AccountSubType',
              type: 'SUBGROUP',
              value: String(account.AccountSubType),
            },
          ]
        : []),
    ],
    type,
    updatedAt: date(account.MetaData?.LastUpdatedTime),
  } as AccountingAccount
}

export function mapCategory(
  category: Record<string, any>,
  type: 'CLASS' | 'DEPARTMENT',
): AccountingCategory {
  return {
    createdAt: date(category.MetaData?.CreateTime),
    id: String(category.Id),
    isActive: category.Active !== false,
    name: category.Name,
    parentId: category.ParentRef?.value,
    raw: category,
    type,
    updatedAt: date(category.MetaData?.LastUpdatedTime),
  } as AccountingCategory
}

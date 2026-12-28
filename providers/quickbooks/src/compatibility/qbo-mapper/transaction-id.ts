// SPDX-License-Identifier: Apache-2.0

export type TransactionLegType = 'credit' | 'debit'

export function encodeTransactionLegId(
  type: TransactionLegType,
  id: string,
  amount: number,
): string {
  return Buffer.from(JSON.stringify({ type, id, amount })).toString('base64')
}

/** Returns the QuickBooks transaction ID inside a transaction leg ID. */
export function decodeTransactionLegId(legId: string | undefined): string | undefined {
  try {
    const { id } = JSON.parse(Buffer.from(legId ?? '', 'base64').toString('utf8'))
    return id ? String(id) : undefined
  } catch {
    return undefined
  }
}

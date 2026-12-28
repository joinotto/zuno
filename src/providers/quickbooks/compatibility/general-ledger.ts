// SPDX-License-Identifier: Apache-2.0

import { ProviderApiError } from '../../../core/index.js'
import { formatDate } from './helpers.js'
import type { ReportDates } from './helpers.js'

type Report = Record<string, any>
type ReadReport = (dates: ReportDates) => Promise<Report>

// The debit and credit columns give the direction of each ledger row.
export const POSTING_COLUMNS = 'txn_type,doc_num,subt_nat_amount,debt_amt,credit_amt'
// QuickBooks cuts a report off near 400,000 cells. The margin covers headings.
const SAFE_CELL_COUNT = 399_000
const CUT_OFF_MESSAGE = /unable to display more data/iu
const DAY_MS = 24 * 60 * 60 * 1_000

/**
 * Reads a complete General Ledger report. QuickBooks cannot page a report, so a
 * report that reaches the cell limit is read again as two shorter date ranges.
 */
export async function readGeneralLedger(read: ReadReport, dates: ReportDates): Promise<Report> {
  const report = await read(dates)

  if (!isCutOff(report.Rows?.Row)) {
    return report
  }

  const start = parseDate(dates.start_date ?? report.Header?.StartPeriod)
  const end = parseDate(dates.end_date ?? report.Header?.EndPeriod)

  if (!(start < end)) {
    throw incompleteLedger('The General Ledger exceeds the QuickBooks limit for its date range.')
  }

  const middle = start + Math.floor((end - start) / DAY_MS / 2) * DAY_MS
  // One request at a time keeps the load on QuickBooks low.
  const first = await readGeneralLedger(read, {
    end_date: formatDate(new Date(middle)),
    start_date: formatDate(new Date(start)),
  })
  const second = await readGeneralLedger(read, {
    end_date: formatDate(new Date(end)),
    start_date: formatDate(new Date(middle + DAY_MS)),
  })

  for (const part of [first, second]) {
    if (part.Rows?.Row?.length && signature(part) !== signature(report)) {
      throw incompleteLedger('The General Ledger changed while its date ranges were read.')
    }
  }

  return {
    ...report,
    Rows: { ...report.Rows, Row: [...(first.Rows?.Row ?? []), ...(second.Rows?.Row ?? [])] },
  }
}

function isCutOff(rows: Report[] = []): boolean {
  const pending = [...rows]
  let cells = 0

  for (let row = pending.pop(); row; row = pending.pop()) {
    const columns: Report[] = row.ColData ?? []
    cells += columns.length

    if (cells >= SAFE_CELL_COUNT || CUT_OFF_MESSAGE.test(String(columns[0]?.value ?? ''))) {
      return true
    }

    for (const child of row.Rows?.Row ?? []) {
      pending.push(child)
    }
  }

  return false
}

/** The parts of a report that must match before rows can be joined. */
function signature(report: Report): string {
  return JSON.stringify([
    report.Header?.ReportBasis,
    report.Header?.Currency,
    (report.Columns?.Column ?? []).map((column: Report) => [column.ColTitle, column.ColType]),
  ])
}

function parseDate(value: unknown): number {
  return Date.parse(`${String(value)}T00:00:00Z`)
}

function incompleteLedger(message: string): ProviderApiError {
  return new ProviderApiError(message, {
    operation: 'reports.generalLedger',
    provider: 'quickbooks',
    status: 502,
  })
}

// SPDX-License-Identifier: Apache-2.0

import { ProviderApiError } from '@ottoai/zuno'

type Report = Record<string, any>
type ReadReport = (dates: { end_date?: string; start_date?: string }) => Promise<Report>

// QuickBooks cuts a report off near 400,000 cells. The margin covers headings.
const safeCellCount = 399_000
const cutOffMessage = /unable to display more data/iu
const dayMs = 24 * 60 * 60 * 1_000

/**
 * Reads a complete General Ledger report. QuickBooks cannot page a report, so a
 * report that reaches the cell limit is read again as two shorter date ranges.
 */
export async function readGeneralLedger(
  read: ReadReport,
  dates: { end_date?: string; start_date?: string },
): Promise<Report> {
  const report = await read(dates)

  if (!isCutOff(report.Rows?.Row)) {
    return report
  }

  const start = parseDate(dates.start_date ?? report.Header?.StartPeriod)
  const end = parseDate(dates.end_date ?? report.Header?.EndPeriod)

  if (!(start < end)) {
    throw incompleteLedger('The General Ledger exceeds the QuickBooks limit for its date range.')
  }

  const middle = start + Math.floor((end - start) / dayMs / 2) * dayMs
  // One request at a time keeps the load on QuickBooks low.
  const first = await readGeneralLedger(read, {
    end_date: formatDate(middle),
    start_date: formatDate(start),
  })
  const second = await readGeneralLedger(read, {
    end_date: formatDate(end),
    start_date: formatDate(middle + dayMs),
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

    if (cells >= safeCellCount || cutOffMessage.test(String(columns[0]?.value ?? ''))) {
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

function formatDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

function incompleteLedger(message: string): ProviderApiError {
  return new ProviderApiError(message, {
    operation: 'reports.generalLedger',
    provider: 'quickbooks',
    status: 502,
  })
}

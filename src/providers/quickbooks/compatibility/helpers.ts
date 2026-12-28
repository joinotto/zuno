// SPDX-License-Identifier: Apache-2.0

import { ProviderApiError, ValidationError } from '../../../core/index.js'
import type { ReportQueryParams } from './types.js'

/** Inclusive report dates, as QuickBooks names them. */
export interface ReportDates {
  end_date?: string
  start_date?: string
}

export function formatDate(value: Date): string {
  return value.toISOString().slice(0, 10)
}

export function escapeQueryValue(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")
}

export function includeInactiveQuery(query?: string): string {
  return [query, 'Active IN (true, false)'].filter(Boolean).join(' AND ')
}

export function previousDate(value?: string): string | undefined {
  return value ? shiftDate(value, -1) : undefined
}

export function shiftDate(value: string, days: number): string {
  const result = new Date(`${value.slice(0, 10)}T00:00:00.000Z`)
  result.setUTCDate(result.getUTCDate() + days)
  return formatDate(result)
}

/** Converts an exclusive `endLt` to the inclusive QuickBooks `end_date`. */
export function reportDates(
  params: Pick<ReportQueryParams, 'endLt' | 'startGte' | 'updatedGte'>,
  operation: string,
): ReportDates {
  if (!params.startGte && !params.endLt && !params.updatedGte) {
    return {
      end_date: formatDate(new Date()),
      start_date: '1900-01-01',
    }
  }

  const endDate = previousDate(params.endLt)
  const startDate = (params.startGte ?? params.updatedGte)?.slice(0, 10)

  if (endDate !== undefined && startDate !== undefined && endDate < startDate) {
    throw new ValidationError('endLt must be after startGte.', {
      operation,
      provider: 'quickbooks',
    })
  }

  return {
    ...(endDate === undefined ? {} : { end_date: endDate }),
    ...(startDate === undefined ? {} : { start_date: startDate }),
  }
}

export function notFound(message: string, operation: string): ProviderApiError {
  return new ProviderApiError(message, {
    operation,
    provider: 'quickbooks',
    status: 404,
  })
}

export function invalidResponse(message: string, operation: string): ProviderApiError {
  return new ProviderApiError(message, {
    operation,
    provider: 'quickbooks',
    status: 502,
  })
}

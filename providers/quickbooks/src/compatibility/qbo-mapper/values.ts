// SPDX-License-Identifier: Apache-2.0

export function date(value?: string): Date | undefined {
  return value ? new Date(value) : undefined
}

export function refId(value?: Record<string, any>): string | undefined {
  return value?.value ? String(value.value) : undefined
}

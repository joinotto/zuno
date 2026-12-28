// SPDX-License-Identifier: Apache-2.0

import { timingSafeEqual } from 'node:crypto'

export interface PlaidBinaryResponse {
  contentHash?: string
  contentType?: string
  data: Uint8Array
  requestId?: string
}

export async function verifyPlaidContentHash(
  data: ArrayBuffer | Uint8Array,
  expectedHash: string,
): Promise<boolean> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(toBytes(data)))
  const actual = toHex(new Uint8Array(digest))
  const expected = expectedHash.trim().toLowerCase()

  return safeEqual(actual, expected)
}

function toBytes(data: ArrayBuffer | Uint8Array): Uint8Array {
  return data instanceof Uint8Array ? data : new Uint8Array(data)
}

function toHex(data: Uint8Array): string {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Compares two values without a timing difference. */
export function safeEqual(actual: string, expected: string): boolean {
  const actualBuffer = Buffer.from(actual)
  const expectedBuffer = Buffer.from(expected)
  return (
    actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer)
  )
}

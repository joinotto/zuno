// SPDX-License-Identifier: Apache-2.0

// QuickBooks sends a `SyncToken` that is not a credential, so each token has a name.
const SENSITIVE_KEY =
  /authorization|secret|password|api.?key|^token$|(?:access|refresh|public|link|processor|id|user|audit.?copy|asset.?report|bank.?account).?token/iu

export function redact<T>(value: T): T {
  return redactValue(value, new WeakSet()) as T
}

function redactValue(value: unknown, seen: WeakSet<object>): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen))
  }

  if (value === null || typeof value !== 'object') {
    return value
  }

  if (seen.has(value)) {
    return '[Circular]'
  }

  seen.add(value)

  const redacted = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactValue(item, seen),
    ]),
  )

  seen.delete(value)
  return redacted
}

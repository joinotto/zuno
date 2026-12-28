// SPDX-License-Identifier: Apache-2.0

import {
  AuthenticationError,
  AuthorizationError,
  ConnectionError,
  ProviderApiError,
  RateLimitError,
  TimeoutError,
} from './errors.js'
import { redact } from './redact.js'
import { createRetryPolicy, getRetryDelay, parseRetryAfter } from './retry.js'
import type {
  FullResponse,
  RequestContext,
  RequestMetadata,
  RetryPolicy,
  Transport,
  TransportOptions,
  TransportRequest,
} from './types.js'

const DEFAULT_TIMEOUT_MS = 30_000
const REQUEST_ID_HEADERS = ['x-request-id', 'request-id']
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function createTransport(options: TransportOptions): Transport {
  const fetchImplementation = options.fetch ?? globalThis.fetch
  const retryPolicy = createRetryPolicy(options.retry)
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  async function request<T>(
    requestOptions: TransportRequest & { response: 'full' },
  ): Promise<FullResponse<T>>
  async function request<T>(requestOptions: TransportRequest & { response?: 'data' }): Promise<T>
  async function request<T>(requestOptions: TransportRequest): Promise<FullResponse<T> | T> {
    const method = requestOptions.init?.method?.toUpperCase() ?? 'GET'
    const url = createUrl(options.baseUrl, requestOptions.path)
    const canRetry =
      SAFE_METHODS.has(method) ||
      requestOptions.safe === true ||
      requestOptions.idempotencyKey !== undefined
    const signal = requestOptions.init?.signal ?? undefined
    const isFull = requestOptions.response === 'full'

    for (let attempt = 1; attempt <= retryPolicy.maxAttempts; attempt += 1) {
      const context: RequestContext = {
        attempt,
        method,
        operation: requestOptions.operation,
        provider: options.provider,
        url,
      }

      await options.hooks?.onRequest?.(context)

      let response: Response
      let raw: Response | undefined
      let data: unknown

      // Only provider failures belong in this block. A failure in application
      // code, such as a hook or a parser, must not repeat the request.
      try {
        signal?.throwIfAborted()
        response = await executeRequest(
          fetchImplementation,
          url,
          createRequestInit(options, requestOptions, url),
          timeoutMs,
        )

        if (response.ok) {
          raw = isFull || options.hooks?.onResponse ? response.clone() : undefined
          data = requestOptions.parse ? undefined : await parseResponse(response)
        }
      } catch (error) {
        const connectionError = createConnectionError(error, context, canRetry, signal)

        if (connectionError.retryable && attempt < retryPolicy.maxAttempts) {
          await retry(context, connectionError, retryPolicy, null, options, signal)
          continue
        }

        await options.hooks?.onError?.({ ...context, error: connectionError })
        throw connectionError
      }

      const metadata = createMetadata(options, requestOptions.operation, attempt, response)

      if (!response.ok) {
        const retryAfter = response.headers.get('retry-after')
        const error = await createProviderError(context, response, metadata, canRetry)

        if (
          canRetry &&
          attempt < retryPolicy.maxAttempts &&
          retryPolicy.retryStatusCodes.has(response.status) &&
          // An earlier retry than the provider allows only fails again.
          (error.retryAfterMs ?? 0) <= retryPolicy.maxDelayMs
        ) {
          await retry(context, error, retryPolicy, retryAfter, options, signal)
          continue
        }

        await options.hooks?.onError?.({ ...context, error })
        throw error
      }

      if (requestOptions.parse) {
        data = await requestOptions.parse(response)
      }

      if (raw) {
        await options.hooks?.onResponse?.({
          ...context,
          metadata,
          response: isFull ? raw.clone() : raw,
        })
      }

      return isFull && raw ? { data: data as T, metadata, raw } : (data as T)
    }

    throw new ConnectionError('The provider request did not complete.', {
      operation: requestOptions.operation,
      provider: options.provider,
    })
  }

  return { request }
}

function createUrl(baseUrl: string | URL, path: string | URL): URL {
  if (path instanceof URL) {
    return new URL(path)
  }

  try {
    return new URL(path)
  } catch {
    const normalizedBase = baseUrl.toString().endsWith('/') ? baseUrl : `${baseUrl.toString()}/`
    return new URL(path.replace(/^\/+/u, ''), normalizedBase)
  }
}

function createRequestInit(
  options: TransportOptions,
  request: TransportRequest,
  url: URL,
): RequestInit {
  // Default headers carry credentials. Do not send them to a different origin.
  const isProviderOrigin = url.origin === new URL(options.baseUrl).origin
  const headers = new Headers(isProviderOrigin ? options.defaultHeaders : undefined)

  for (const [key, value] of new Headers(request.init?.headers)) {
    headers.set(key, value)
  }

  if (request.idempotencyKey !== undefined && !headers.has('idempotency-key')) {
    headers.set('idempotency-key', request.idempotencyKey)
  }

  return {
    ...request.init,
    headers,
  }
}

async function executeRequest(
  fetchImplementation: typeof globalThis.fetch,
  url: URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(
    () => controller.abort(new DOMException('The request timed out.', 'TimeoutError')),
    timeoutMs,
  )
  const abort = () => controller.abort(init.signal?.reason)
  init.signal?.addEventListener('abort', abort, { once: true })

  try {
    const response = await fetchImplementation(url, {
      ...init,
      signal: controller.signal,
    })
    // Finish the download here so that the timeout also covers the body.
    await response.clone().arrayBuffer()
    return response
  } catch (error) {
    throw controller.signal.aborted ? controller.signal.reason : error
  } finally {
    clearTimeout(timeout)
    init.signal?.removeEventListener('abort', abort)
  }
}

function createConnectionError(
  error: unknown,
  context: RequestContext,
  canRetry: boolean,
  signal: AbortSignal | undefined,
): ConnectionError | TimeoutError {
  const errorOptions = {
    cause: error,
    operation: context.operation,
    provider: context.provider,
    retryable: canRetry,
  }

  if (signal?.aborted) {
    return new ConnectionError('The provider request was cancelled.', {
      ...errorOptions,
      retryable: false,
    })
  }

  return error instanceof DOMException && error.name === 'TimeoutError'
    ? new TimeoutError('The provider request timed out.', errorOptions)
    : new ConnectionError('The provider request failed.', errorOptions)
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined
  }

  const contentType = response.headers.get('content-type')

  if (contentType?.includes('application/json') === true) {
    return response.json()
  }

  return response.text()
}

function createMetadata(
  options: TransportOptions,
  operation: string,
  attempts: number,
  response: Response,
): RequestMetadata {
  const limit = parseHeaderNumber(response.headers.get('x-ratelimit-limit'))
  const remaining = parseHeaderNumber(response.headers.get('x-ratelimit-remaining'))
  const reset = response.headers.get('x-ratelimit-reset')
  const resetAt = reset === null ? undefined : parseResetDate(reset)
  const rateLimit =
    limit === undefined && remaining === undefined && resetAt === undefined
      ? undefined
      : { limit, remaining, resetAt }

  return {
    attempts,
    operation,
    provider: options.provider,
    rateLimit,
    requestId:
      [...(options.requestIdHeaders ?? []), ...REQUEST_ID_HEADERS]
        .map((name) => response.headers.get(name))
        .find((id) => id !== null) ?? undefined,
    status: response.status,
  }
}

function parseHeaderNumber(value: string | null): number | undefined {
  if (value === null) {
    return undefined
  }

  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function parseResetDate(value: string): Date | undefined {
  const numeric = Number(value)
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 10_000_000_000 ? numeric * 1_000 : numeric)
    : new Date(value)

  return Number.isNaN(date.getTime()) ? undefined : date
}

async function createProviderError(
  context: RequestContext,
  response: Response,
  metadata: RequestMetadata,
  canRetry: boolean,
): Promise<ProviderApiError> {
  const body = redact(await parseErrorBody(response))
  const errorOptions = {
    body,
    operation: context.operation,
    provider: context.provider,
    requestId: metadata.requestId,
    // A provider rejects a rate-limited request before it changes data. After
    // other failures, a repeated write can create a duplicate.
    retryable:
      response.status === 429 || (canRetry && (response.status === 408 || response.status >= 500)),
    retryAfterMs: parseRetryAfter(response.headers.get('retry-after')),
    status: response.status,
  }

  if (response.status === 401) {
    return new AuthenticationError('Provider authentication failed.', errorOptions)
  }

  if (response.status === 403) {
    return new AuthorizationError('Provider authorization failed.', errorOptions)
  }

  if (response.status === 429) {
    return new RateLimitError('The provider rate limit was exceeded.', errorOptions)
  }

  return new ProviderApiError('The provider returned an error.', errorOptions)
}

async function parseErrorBody(response: Response): Promise<unknown> {
  const text = await response.text()

  if (text === '') {
    return undefined
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

async function retry(
  context: RequestContext,
  error: unknown,
  policy: RetryPolicy,
  retryAfter: string | null,
  options: TransportOptions,
  signal: AbortSignal | undefined,
): Promise<void> {
  const delayMs = getRetryDelay(context.attempt, policy, retryAfter)
  await options.hooks?.onRetry?.({ ...context, delayMs, error })
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, delayMs)
    signal?.addEventListener('abort', finish, { once: true })
  })
}

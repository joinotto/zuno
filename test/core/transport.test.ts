// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest'
import {
  AuthorizationError,
  ConnectionError,
  createTransport,
  ProviderApiError,
  RateLimitError,
  TimeoutError,
} from '../../src/core/index.js'
import type { AuthenticationError } from '../../src/core/index.js'

describe('transport', () => {
  it('returns data and response metadata', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ id: 'account-1' }), {
        headers: {
          'content-type': 'application/json',
          intuit_tid: 'request-1',
          'x-ratelimit-remaining': '9',
        },
      }),
    )
    const transport = createTransport({
      baseUrl: 'https://example.test/v1/',
      requestIdHeaders: ['intuit_tid'],
      fetch: fetchImplementation,
      provider: 'test',
    })

    const result = await transport.request<{ id: string }>({
      operation: 'accounts.get',
      path: '/accounts/1',
      response: 'full',
    })

    expect(result.data).toEqual({ id: 'account-1' })
    expect(result.metadata).toMatchObject({
      attempts: 1,
      operation: 'accounts.get',
      provider: 'test',
      rateLimit: { remaining: 9 },
      requestId: 'request-1',
      status: 200,
    })
    expect(fetchImplementation).toHaveBeenCalledWith(
      new URL('https://example.test/v1/accounts/1'),
      expect.any(Object),
    )
  })

  it('maps authentication errors and redacts tokens', async () => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async () =>
        new Response(JSON.stringify({ accessToken: 'secret' }), {
          headers: { 'content-type': 'application/json' },
          status: 401,
        }),
      provider: 'test',
    })

    const request = transport.request({
      operation: 'accounts.list',
      path: '/accounts',
    })

    await expect(request).rejects.toMatchObject({
      body: { accessToken: '[REDACTED]' },
      name: 'AuthenticationError',
      retryable: false,
      status: 401,
    } satisfies Partial<AuthenticationError>)
  })

  it('retries safe requests', async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          headers: { 'content-type': 'application/json' },
        }),
      )
    const onRetry = vi.fn()
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: fetchImplementation,
      hooks: { onRetry },
      provider: 'test',
      retry: { baseDelayMs: 0, maxDelayMs: 0 },
    })

    await expect(
      transport.request({
        operation: 'health.get',
        path: '/health',
      }),
    ).resolves.toEqual({ ok: true })
    expect(fetchImplementation).toHaveBeenCalledTimes(2)
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('does not retry an unsafe request without an idempotency key', async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('busy', { status: 503 }))
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: fetchImplementation,
      provider: 'test',
      retry: { baseDelayMs: 0, maxDelayMs: 0 },
    })

    await expect(
      transport.request({
        init: { method: 'POST' },
        operation: 'invoice.create',
        path: '/invoices',
      }),
    ).rejects.toMatchObject({ status: 503 })
    expect(fetchImplementation).toHaveBeenCalledOnce()
  })

  it('maps rate-limit errors after all attempts', async () => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async () => new Response('', { status: 429 }),
      provider: 'test',
      retry: { baseDelayMs: 0, maxAttempts: 1, maxDelayMs: 0 },
    })

    await expect(
      transport.request({
        operation: 'accounts.list',
        path: '/accounts',
      }),
    ).rejects.toBeInstanceOf(RateLimitError)
  })

  it('maps network failures', async () => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async () => {
        throw new Error('offline')
      },
      provider: 'test',
      retry: { baseDelayMs: 0, maxAttempts: 1, maxDelayMs: 0 },
    })

    await expect(
      transport.request({
        operation: 'accounts.list',
        path: '/accounts',
      }),
    ).rejects.toBeInstanceOf(ConnectionError)
  })

  it('supports text and empty responses', async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('ready'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: fetchImplementation,
      provider: 'test',
    })

    await expect(
      transport.request({
        operation: 'health.get',
        path: 'https://status.example.test/health',
      }),
    ).resolves.toBe('ready')
    await expect(
      transport.request({
        operation: 'health.delete',
        path: '/health',
      }),
    ).resolves.toBeUndefined()
  })

  it('supports custom response parsing', async () => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async () => new Response('42'),
      provider: 'test',
    })

    await expect(
      transport.request({
        operation: 'value.get',
        parse: async (response) => Number(await response.text()),
        path: '/value',
      }),
    ).resolves.toBe(42)
  })

  it('retries an unsafe request with an idempotency key', async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('created', { status: 201 }))
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: fetchImplementation,
      provider: 'test',
      retry: { baseDelayMs: 0, maxDelayMs: 0 },
    })

    await expect(
      transport.request({
        idempotencyKey: 'request-1',
        init: { method: 'POST' },
        operation: 'invoice.create',
        path: '/invoices',
      }),
    ).resolves.toBe('created')

    const secondCall = fetchImplementation.mock.calls[1]
    const headers = new Headers(secondCall?.[1]?.headers)
    expect(headers.get('idempotency-key')).toBe('request-1')
  })

  it.each([
    [403, AuthorizationError],
    [400, ProviderApiError],
  ])('maps status %s errors', async (status, ErrorType) => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async () => new Response('', { status }),
      provider: 'test',
    })

    await expect(
      transport.request({
        init: { method: 'POST' },
        operation: 'accounts.update',
        path: '/accounts',
      }),
    ).rejects.toBeInstanceOf(ErrorType)
  })

  it('maps request timeouts', async () => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
      provider: 'test',
      retry: { maxAttempts: 1 },
      timeoutMs: 1,
    })

    await expect(
      transport.request({
        operation: 'accounts.list',
        path: '/accounts',
      }),
    ).rejects.toBeInstanceOf(TimeoutError)
  })

  it('applies the timeout to the response body', async () => {
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async (_input, init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener('abort', () => {
                controller.error(init.signal?.reason)
              })
            },
          }),
        ),
      provider: 'test',
      retry: { maxAttempts: 1 },
      timeoutMs: 5,
    })

    await expect(
      transport.request({ operation: 'accounts.list', path: '/accounts' }),
    ).rejects.toBeInstanceOf(TimeoutError)
  })

  it('does not repeat a cancelled request', async () => {
    const controller = new AbortController()
    const fetchImplementation = vi.fn<typeof fetch>().mockImplementation(async () => {
      controller.abort()
      throw new Error('aborted')
    })
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: fetchImplementation,
      provider: 'test',
      retry: { baseDelayMs: 0 },
    })
    const request = {
      init: { signal: controller.signal },
      operation: 'accounts.list',
      path: '/accounts',
    }

    await expect(transport.request(request)).rejects.toMatchObject({
      message: 'The provider request was cancelled.',
      retryable: false,
    })
    await expect(transport.request(request)).rejects.toBeInstanceOf(ConnectionError)
    expect(fetchImplementation).toHaveBeenCalledOnce()
  })

  it('stops waiting for a retry when the caller cancels', async () => {
    const controller = new AbortController()
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: async () => new Response('busy', { status: 503 }),
      hooks: { onRetry: () => void setTimeout(() => controller.abort(), 1) },
      provider: 'test',
      retry: { baseDelayMs: 60_000, maxDelayMs: 60_000 },
    })

    await expect(
      transport.request({
        init: { signal: controller.signal },
        operation: 'accounts.list',
        path: '/accounts',
      }),
    ).rejects.toMatchObject({ message: 'The provider request was cancelled.' })
  })

  it('does not repeat a request when application code fails', async () => {
    const failure = new Error('application defect')
    const fail = () => {
      throw failure
    }
    const fetchImplementation = vi.fn<typeof fetch>(async () => new Response('ready'))
    const createTestTransport = (hooks = {}) =>
      createTransport({
        baseUrl: 'https://example.test',
        fetch: fetchImplementation,
        hooks,
        provider: 'test',
      })
    const request = { operation: 'health.get', path: '/health' }

    await expect(createTestTransport({ onResponse: fail }).request(request)).rejects.toBe(failure)
    await expect(createTestTransport().request({ ...request, parse: fail })).rejects.toBe(failure)
    expect(fetchImplementation).toHaveBeenCalledTimes(2)
  })

  it('keeps default headers on the provider origin', async () => {
    const fetchImplementation = vi.fn<typeof fetch>(async () => new Response('ready'))
    const transport = createTransport({
      baseUrl: 'https://example.test',
      defaultHeaders: { authorization: 'Bearer secret' },
      fetch: fetchImplementation,
      provider: 'test',
    })

    await transport.request({ operation: 'a', path: 'https://example.test/a' })
    await transport.request({ operation: 'b', path: 'https://other.test/b' })

    expect(
      fetchImplementation.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get('authorization'),
      ),
    ).toEqual(['Bearer secret', null])
  })

  it('marks only repeatable failures as retryable', async () => {
    const send = (status: number, init?: RequestInit) =>
      createTransport({
        baseUrl: 'https://example.test',
        fetch: async () => new Response('', { status }),
        provider: 'test',
        retry: { maxAttempts: 1 },
      }).request({ operation: 'contacts.write', path: '/contacts', ...(init ? { init } : {}) })
    const post = { method: 'POST' }

    await expect(send(503)).rejects.toMatchObject({ retryable: true })
    await expect(send(503, post)).rejects.toMatchObject({ retryable: false })
    await expect(send(429, post)).rejects.toMatchObject({ retryable: true })
  })

  it('does not retry before the provider allows it', async () => {
    const fetchImplementation = vi.fn<typeof fetch>(
      async () => new Response('', { headers: { 'retry-after': '60' }, status: 429 }),
    )
    const transport = createTransport({
      baseUrl: 'https://example.test',
      fetch: fetchImplementation,
      provider: 'test',
    })

    await expect(
      transport.request({ operation: 'accounts.list', path: '/accounts' }),
    ).rejects.toMatchObject({ retryAfterMs: 60_000 })
    expect(fetchImplementation).toHaveBeenCalledOnce()
  })
})

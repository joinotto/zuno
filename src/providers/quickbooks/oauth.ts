// SPDX-License-Identifier: Apache-2.0

import {
  AuthenticationError,
  ConnectionError,
  parseRetryAfter,
  ProviderApiError,
  RateLimitError,
  redact,
  TimeoutError,
} from '../../core/index.js'
import type { QuickBooksOAuthConfig, QuickBooksRecord, QuickBooksTokenSet } from './types.js'

const AUTHORIZE_URL = 'https://appcenter.intuit.com/connect/oauth2'
const TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer'
const REVOKE_URL = 'https://developer.api.intuit.com/v2/oauth2/tokens/revoke'
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_SCOPE = 'com.intuit.quickbooks.accounting'

export class QuickBooksOAuth {
  readonly #config: QuickBooksOAuthConfig
  readonly #fetch: typeof globalThis.fetch

  constructor(config: QuickBooksOAuthConfig) {
    this.#config = config
    this.#fetch = config.fetch ?? globalThis.fetch
  }

  getAuthorizationUrl(state: string, scopes: readonly string[] = [DEFAULT_SCOPE]): string {
    const parameters = new URLSearchParams({
      client_id: this.#config.clientId,
      redirect_uri: this.#config.redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      state,
    })

    return `${AUTHORIZE_URL}?${parameters.toString()}`
  }

  exchangeCode(code: string): Promise<QuickBooksTokenSet> {
    return this.#requestToken(
      new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        redirect_uri: this.#config.redirectUri,
      }),
      'oauth.exchangeCode',
    )
  }

  refresh(refreshToken: string): Promise<QuickBooksTokenSet> {
    return this.#requestToken(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
      'oauth.refresh',
    )
  }

  async revoke(token: string): Promise<void> {
    await this.#send(REVOKE_URL, JSON.stringify({ token }), 'application/json', 'oauth.revoke')
  }

  async #requestToken(body: URLSearchParams, operation: string): Promise<QuickBooksTokenSet> {
    const payload = await this.#send(
      TOKEN_URL,
      body,
      'application/x-www-form-urlencoded',
      operation,
    )

    const accessToken = stringValue(payload.access_token)
    const refreshToken = stringValue(payload.refresh_token)

    if (accessToken === '' || refreshToken === '') {
      throw new AuthenticationError('QuickBooks returned an incomplete token response.', {
        body: redact(payload),
        operation,
        provider: 'quickbooks',
        status: 502,
      })
    }

    const now = Date.now()
    const accessTokenLifetime = numberValue(payload.expires_in) ?? 3_600
    const refreshTokenLifetime = numberValue(payload.x_refresh_token_expires_in)

    return {
      accessToken,
      accessTokenExpiresAt: new Date(now + accessTokenLifetime * 1_000),
      refreshToken,
      refreshTokenExpiresAt:
        refreshTokenLifetime === undefined
          ? undefined
          : new Date(now + refreshTokenLifetime * 1_000),
      scopes: stringValue(payload.scope)
        .split(' ')
        .filter((scope) => scope !== ''),
    }
  }

  async #send(
    url: string,
    body: string | URLSearchParams,
    contentType: string,
    operation: string,
  ): Promise<QuickBooksRecord> {
    // An authorization code works only once, so its exchange is not repeatable.
    const repeatable = operation !== 'oauth.exchangeCode'
    let response: Response
    let payload: QuickBooksRecord

    try {
      response = await this.#fetch(url, {
        body,
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${this.#credentials()}`,
          'Content-Type': contentType,
        },
        method: 'POST',
        signal: AbortSignal.timeout(this.#config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      })
      payload = await parseBody(response)
    } catch (error) {
      const Failure =
        error instanceof DOMException && error.name === 'TimeoutError'
          ? TimeoutError
          : ConnectionError
      throw new Failure('The QuickBooks OAuth request failed.', {
        cause: error,
        operation,
        provider: 'quickbooks',
        retryable: repeatable,
      })
    }

    if (response.ok) {
      return payload
    }

    const { status } = response
    const isTemporary = status === 408 || status >= 500
    // A temporary failure says nothing about the credentials of the user.
    const Failure =
      status === 429
        ? RateLimitError
        : isTemporary || operation === 'oauth.revoke'
          ? ProviderApiError
          : AuthenticationError
    throw new Failure(
      stringValue(payload.error_description ?? payload.error, 'QuickBooks OAuth request failed.'),
      {
        body: redact(payload),
        operation,
        provider: 'quickbooks',
        retryable: status === 429 || (isTemporary && repeatable),
        retryAfterMs: parseRetryAfter(response.headers.get('retry-after')),
        status,
      },
    )
  }

  #credentials(): string {
    return Buffer.from(`${this.#config.clientId}:${this.#config.clientSecret}`).toString('base64')
  }
}

async function parseBody(response: Response): Promise<QuickBooksRecord> {
  const text = await response.text()

  if (text === '') {
    return {}
  }

  try {
    return JSON.parse(text) as QuickBooksRecord
  } catch {
    return { message: text }
  }
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : fallback
}

function numberValue(value: unknown): number | undefined {
  const result = Number(value)
  return Number.isFinite(result) ? result : undefined
}

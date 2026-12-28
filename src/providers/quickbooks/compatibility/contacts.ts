// SPDX-License-Identifier: Apache-2.0

import { escapeQueryValue, includeInactiveQuery, invalidResponse, notFound } from './helpers.js'
import { contactToQuickBooks, decodeContactId, mapContact } from './qbo-mapper/index.js'
import type { QuickBooksReader, QuickBooksRequester } from './reader.js'
import type { AccountingContact, AccountQueryParams, ContactQueryParams } from './types.js'

/** Customers and suppliers. */
export class ContactOperations {
  readonly #client: QuickBooksRequester
  readonly #reader: QuickBooksReader

  constructor(client: QuickBooksRequester, reader: QuickBooksReader) {
    this.#client = client
    this.#reader = reader
  }

  async listContacts(params: ContactQueryParams = {}): Promise<AccountingContact[]> {
    const types = params.type ? [params.type] : (['CUSTOMER', 'SUPPLIER'] as const)
    const queryParams: AccountQueryParams = {
      query: includeInactiveQuery(params.query),
      ...(params.updatedGte === undefined ? {} : { updatedGte: params.updatedGte }),
    }
    const contacts = await Promise.all(
      types.map(async (type) => {
        const entity = type === 'CUSTOMER' ? 'Customer' : 'Vendor'
        const rows = await this.#reader.query(entity, queryParams)
        return rows.map((row) => mapContact(row, type))
      }),
    )
    const filtered = contacts.flat()
    const offset = params.offset ?? 0
    return filtered.slice(offset, offset + (params.limit ?? filtered.length))
  }

  async getContact(id: string): Promise<AccountingContact> {
    const decoded = decodeContactId(id)
    const types = decoded.type ? [decoded.type] : (['CUSTOMER', 'SUPPLIER'] as const)

    for (const type of types) {
      const entity = type === 'CUSTOMER' ? 'Customer' : 'Vendor'
      const rows = await this.#reader.query(entity, {
        query: `Id = '${escapeQueryValue(decoded.id)}'`,
      })

      if (rows[0]) {
        return mapContact(rows[0], type)
      }
    }

    throw notFound('Contact not found.', 'contacts.get')
  }

  async createContact(contact: AccountingContact): Promise<AccountingContact> {
    const isSupplier = contact.isSupplier === true && contact.isCustomer !== true
    const entity = isSupplier ? 'vendor' : 'customer'
    const type = isSupplier ? 'SUPPLIER' : 'CUSTOMER'
    const payload = await this.#client.request<Record<string, any>>(
      this.#client.withMinorVersion(this.#client.companyPath(entity)),
      {
        body: JSON.stringify(contactToQuickBooks(contact)),
        method: 'POST',
      },
      'contacts.create',
    )
    const result = payload[capitalize(entity)]

    if (!result) {
      throw invalidResponse('QuickBooks did not return the created contact.', 'contacts.create')
    }

    return mapContact(result, type)
  }

  async patchContact(id: string, contact: AccountingContact): Promise<AccountingContact> {
    const decoded = decodeContactId(id)
    const existing = await this.getContact(id)
    const entity =
      existing.isSupplier === true && existing.isCustomer !== true ? 'vendor' : 'customer'
    const type = entity === 'vendor' ? 'SUPPLIER' : 'CUSTOMER'
    const payload = await this.#client.request<Record<string, any>>(
      this.#client.withMinorVersion(`${this.#client.companyPath(entity)}?operation=update`),
      {
        body: JSON.stringify({
          ...contactToQuickBooks(contact),
          // Without a new name, a sparse update keeps the current one.
          DisplayName: contact.name,
          Id: decoded.id,
          SyncToken: existing.raw?.SyncToken,
          sparse: true,
        }),
        method: 'POST',
      },
      'contacts.update',
    )
    const result = payload[capitalize(entity)]

    if (!result) {
      throw invalidResponse('QuickBooks did not return the updated contact.', 'contacts.update')
    }

    return mapContact(result, type)
  }
}

function capitalize(value: string): string {
  return `${value[0]?.toUpperCase() ?? ''}${value.slice(1)}`
}

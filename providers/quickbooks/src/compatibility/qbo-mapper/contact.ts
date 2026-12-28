// SPDX-License-Identifier: Apache-2.0

import type { AccountingAddress, AccountingContact } from '../types.js'
import { date } from './values.js'

export function mapContact(
  contact: Record<string, any>,
  type: 'CUSTOMER' | 'SUPPLIER',
): AccountingContact {
  return {
    balanceAmount: contact.Balance,
    billingAddress: address(contact.BillAddr),
    companyName: contact.CompanyName,
    createdAt: date(contact.MetaData?.CreateTime),
    currency: contact.CurrencyRef?.value,
    emails: contact.PrimaryEmailAddr?.Address
      ? [{ email: contact.PrimaryEmailAddr.Address, type: 'WORK' }]
      : [],
    firstName: contact.GivenName,
    id: encodeContactId(type, String(contact.Id)),
    isActive: contact.Active !== false,
    isCustomer: type === 'CUSTOMER',
    isSupplier: type === 'SUPPLIER',
    lastName: contact.FamilyName,
    name: contact.DisplayName ?? contact.CompanyName ?? contact.FullyQualifiedName,
    notes: contact.Notes,
    raw: contact,
    shippingAddress: address(contact.ShipAddr),
    telephones: contact.PrimaryPhone?.FreeFormNumber
      ? [{ telephone: contact.PrimaryPhone.FreeFormNumber, type: 'WORK' }]
      : [],
    updatedAt: date(contact.MetaData?.LastUpdatedTime),
  } as AccountingContact
}

export function encodeContactId(type: 'CUSTOMER' | 'SUPPLIER', id: string): string {
  return Buffer.from(JSON.stringify({ type, c_id: id })).toString('base64')
}

export function decodeContactId(id: string): {
  id: string
  type?: 'CUSTOMER' | 'SUPPLIER'
} {
  try {
    const decoded = JSON.parse(Buffer.from(id, 'base64').toString('utf8'))

    if ((decoded.type === 'CUSTOMER' || decoded.type === 'SUPPLIER') && decoded.c_id) {
      return { id: String(decoded.c_id), type: decoded.type }
    }
  } catch {
    return { id }
  }

  return { id }
}

export function contactToQuickBooks(contact: AccountingContact): Record<string, any> {
  return {
    Active: contact.isActive,
    CompanyName: contact.companyName,
    DisplayName: contact.name ?? contact.companyName,
    FamilyName: contact.lastName,
    GivenName: contact.firstName,
    Notes: contact.notes,
    PrimaryEmailAddr: contact.emails?.[0]?.email ? { Address: contact.emails[0].email } : undefined,
    PrimaryPhone: contact.telephones?.[0]?.telephone
      ? { FreeFormNumber: contact.telephones[0].telephone }
      : undefined,
  }
}

function address(value?: Record<string, any>): AccountingAddress | undefined {
  if (!value) {
    return undefined
  }

  return {
    addressLine1: value.Line1,
    addressLine2: value.Line2,
    city: value.City,
    country: value.Country,
    postalCode: value.PostalCode,
    state: value.CountrySubDivisionCode,
  }
}
